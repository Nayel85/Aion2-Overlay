//! Nayel Overlay's engine: captures the game's traffic, runs A2Tools DPS Meter's
//! parser on it, and tracks the pet collection and the rest the overlay shows.
//! Two ways to run it:
//!
//!   nayel-engine [--data collection.json] [--paused] [--replay X.pcap [--speed 4]]
//!       the app's helper: JSON lines on stdin and stdout (sidecar.rs)
//!   nayel-engine replay <file> [--every <s>] [--mode <target mode>]
//!       a recording through the meter and the tracker as fast as it reads,
//!       timed by capture time: the tracker's events and a `dps` line every
//!       `--every` seconds of the recording (and at its end) on stdout, the
//!       final meter as a table on stderr. Nothing is saved.
//!
//! Logs go to stderr.

mod aggro;
mod bests;
mod capture;
mod focus;
mod grab;
#[allow(dead_code)] // copied whole from upstream; export_fight_json unused
mod history;
mod meter;
mod replay;
mod sidecar;
mod tracker;

use std::io::Write;
use std::path::PathBuf;
use std::sync::Arc;

use a2tools_dps_meter_lib::capture::frame_tap;
use a2tools_dps_meter_lib::clock;
use parking_lot::Mutex;
use serde_json::{Value, json};

use meter::Meter;

fn main() {
    tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        .with_ansi(false)
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = match args.first().map(String::as_str) {
        Some("replay") => replay(&args[1..]),
        Some("stagger") => stagger(&args[1..]),
        Some("--version") => {
            println!("{}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        _ => sidecar::Options::parse(&args).and_then(sidecar::run),
    };
    if let Err(e) = result {
        eprintln!("{e}");
        std::process::exit(1);
    }
}

/// One JSON line on stdout.
pub fn emit(event: &Value) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{event}");
    let _ = out.flush();
}

/// `{"type": kind, ...fields}`.
pub fn event(kind: &str, fields: Value) -> Value {
    let mut ev = json!({ "type": kind });
    if let (Some(ev), Value::Object(fields)) = (ev.as_object_mut(), fields) {
        ev.extend(fields);
    }
    ev
}

/// `nayel-engine stagger <log>...`: each player's crit rate on bosses while the boss is staggered
/// (its Stagger effect on: 10000002, 10000052, 150020) and while it is not, the recordings replayed.
/// A check of the game's 50% crit cap: a staggered boss said to take crits on ~95% of hits.
fn stagger(args: &[String]) -> Result<(), String> {
    use std::collections::HashMap;
    const STAGGER: [u32; 3] = [10_000_002, 10_000_052, 150_020];
    // (player, skill) -> [in hits, in crits, out hits, out crits]
    let mut all: HashMap<(String, i32), [u64; 4]> = HashMap::new();
    let mut on_targets: HashMap<u32, u64> = HashMap::new();
    let mut by_second: HashMap<String, [[u64; 2]; 16]> = HashMap::new();
    for path in args {
        let payloads = match capture::recording::read(&PathBuf::from(path)) {
            Ok(p) => p,
            Err(_) => frame_log_payloads(path)?,
        };
        let meter = Arc::new(Meter::new());
        let hits: Arc<Mutex<Vec<(i64, i32, i32, i32, bool)>>> = Arc::default();
        let sink = hits.clone();
        meter.storage.set_on_hit(move |h| {
            if !h.is_dot() && h.damage() > 0 {
                sink.lock().push((h.timestamp(), h.actor_id(), h.target_id(), h.skill_code(), h.is_crit()));
            }
        });
        replay::run(&meter, payloads, None, |_, _| {})?;
        let names = meter.storage.get_nicknames();
        let instances = meter.storage.abnormal_instances(0, i64::MAX);
        let targets: std::collections::HashSet<i32> = hits.lock().iter().map(|h| h.2).collect();
        for i in instances.iter().filter(|i| targets.contains(&i.entity) && !names.contains_key(&i.entity)) {
            *on_targets.entry(i.abnormal).or_default() += 1;
        }
        // The gauge's breaks (the meter's stagger log): the boss staggered from the break on.
        let breaks: Vec<(i32, i64)> = meter
            .storage
            .fight_stagger(0, i64::MAX / 4)
            .into_iter()
            .filter(|w| w.result == a2tools_dps_meter_lib::combat::stagger::Outcome::Break)
            .map(|w| (w.entity, w.end))
            .collect();
        let windows: Vec<(i32, i64, i64)> = instances
            .iter()
            .filter(|i| STAGGER.contains(&i.abnormal))
            .map(|i| (i.entity, i.start_ms, i.end_ms.unwrap_or(i64::MAX)))
            .collect();
        eprintln!("  {} breaks; stagger effects lasting {:?} ms", breaks.len(), windows.iter().map(|w| w.2.saturating_sub(w.1)).take(8).collect::<Vec<_>>());
        eprintln!("{path}: {} hits, {} stagger windows", hits.lock().len(), windows.len());
        for &(ts, actor, target, skill, crit) in hits.lock().iter() {
            let Some(name) = names.get(&actor) else { continue };
            let staggered = windows.iter().any(|&(e, a, b)| e == target && ts >= a && ts <= b);
            let r = all.entry((name.clone(), (skill / 10_000) * 10_000)).or_default();
            let k = if staggered { 0 } else { 2 };
            r[k] += 1;
            r[k + 1] += u64::from(crit);
            // Seconds since the last break on that boss (0-14), else 15.
            let since = breaks.iter().filter(|&&(e, at)| e == target && ts >= at).map(|&(_, at)| (ts - at) / 1000).min().unwrap_or(15).min(15) as usize;
            let b = by_second.entry(name.clone()).or_insert([[0u64; 2]; 16]);
            b[since][0] += 1;
            b[since][1] += u64::from(crit);
        }
    }
    let mut top: Vec<_> = on_targets.into_iter().collect();
    top.sort_by(|a, b| b.1.cmp(&a.1));
    eprintln!("effects most on the targets: {:?}", &top[..top.len().min(25)]);
    emit(&json!({ "skills": all.into_iter().map(|((n, s), r)| json!([n, s, r])).collect::<Vec<_>>(), "afterBreak": by_second }));
    Ok(())
}

/// The app's packet log (`recordings/packets-*.txt`: `hh:mm:ss.mmm | op | len | hex` from the
/// opcode on, the day in its header) as payloads: each message framed again (`<varint>` + bytes,
/// the tap's framing), on one server port.
fn frame_log_payloads(path: &str) -> Result<Vec<a2tools_dps_meter_lib::capture::captured_payload::CapturedPayload>, String> {
    let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let day = text
        .lines()
        .next()
        .and_then(|l| l.split("started ").nth(1))
        .and_then(|d| chrono::NaiveDate::parse_from_str(d.get(..10)?, "%Y-%m-%d").ok())
        .ok_or("no start date in the log's header")?;
    let base = day.and_hms_opt(0, 0, 0).map(|d| d.and_utc().timestamp_millis()).unwrap_or(0);
    let mut out = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split('|').map(str::trim).collect();
        let t: Vec<f64> = parts.first().map(|t| t.split(':').filter_map(|x| x.parse().ok()).collect()).unwrap_or_default();
        if parts.len() != 4 || t.len() != 3 {
            continue;
        }
        let at = base + ((t[0] * 3600.0 + t[1] * 60.0 + t[2]) * 1000.0) as i64;
        let bytes: Vec<u8> = (0..parts[3].len()).step_by(2).filter_map(|i| u8::from_str_radix(parts[3].get(i..i + 2)?, 16).ok()).collect();
        let mut v = (bytes.len() + 4) as u32;
        let mut data = Vec::new();
        loop {
            let b = (v & 0x7F) as u8;
            v >>= 7;
            if v == 0 {
                data.push(b);
                break;
            }
            data.push(b | 0x80);
        }
        data.extend_from_slice(&bytes);
        out.push(a2tools_dps_meter_lib::capture::captured_payload::CapturedPayload {
            src_port: 13_328, dst_port: 50_000, data, device_name: Some("frame log".into()), captured_at_ms: at,
            src_ip: None, dst_ip: None, tcp_seq: 0, tcp_ack: 0,
        });
    }
    Ok(out)
}

fn replay(args: &[String]) -> Result<(), String> {
    let mut path = None;
    let mut every_ms: Option<i64> = None;
    let mut mode = None;
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        match arg.as_str() {
            "--every" => {
                let s: f64 = rest.next().and_then(|v| v.parse().ok()).ok_or("--every needs seconds")?;
                every_ms = Some((s * 1000.0) as i64);
            }
            "--mode" => mode = Some(rest.next().ok_or("--mode needs a target mode")?.clone()),
            _ if path.is_none() => path = Some(PathBuf::from(arg)),
            _ => return Err(format!("unexpected argument {arg:?}")),
        }
    }
    let path = path.ok_or("replay needs a file: a .pcap, .pcapng or A2Tools packet log")?;

    let payloads = capture::recording::read(&path)?;
    tracing::info!("{}: {} TCP payloads", path.display(), payloads.len());

    let meter = Arc::new(Meter::new());
    if let Some(mode) = &mode {
        if !meter.set_target_mode(mode) {
            return Err(format!("unknown target mode {mode:?}; one of {}", meter::TARGET_MODES.join(", ")));
        }
    }
    // The tracker reads the same frames, from an empty collection.
    let tracker = Arc::new(Mutex::new(tracker::Tracker::new(
        tracker::store::Store::default(),
        None,
        meter.npcs.clone(),
        meter.storage.clone(),
        Box::new(|ev| emit(&ev)),
    )));
    frame_tap::set(Some(Arc::new(move |frame: &[u8]| tracker.lock().frame(clock::now_ms(), frame))));
    let last = replay::run(&meter, payloads, every_ms, |mut dps, at| {
        dps["at"] = json!(at);
        emit(&event("dps", dps));
    })?;
    emit(&event("dps", last.clone()));
    eprint!("{}", table(&last));
    Ok(())
}

/// The meter as a table, for a person reading a replay's result.
fn table(dps: &Value) -> String {
    let mut out = format!(
        "\nTarget: {} (mode {}, {:.1} s)\n",
        dps["targetName"].as_str().filter(|s| !s.is_empty()).unwrap_or("-"),
        dps["targetMode"].as_str().unwrap_or("-"),
        dps["battleTime"].as_i64().unwrap_or_default() as f64 / 1000.0,
    );
    let mut rows: Vec<&Value> = dps["map"].as_object().map(|m| m.values().collect()).unwrap_or_default();
    rows.sort_by(|a, b| b["amount"].as_f64().partial_cmp(&a["amount"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    out += &format!("{:<20} {:<12} {:>12} {:>14} {:>7}\n", "Name", "Class", "DPS", "Damage", "%");
    for row in rows {
        out += &format!(
            "{:<20} {:<12} {:>12.0} {:>14.0} {:>6.1}%\n",
            row["nickname"].as_str().unwrap_or_default(),
            row["job"].as_str().unwrap_or_default(),
            row["dps"].as_f64().unwrap_or_default(),
            row["amount"].as_f64().unwrap_or_default(),
            row["damageContribution"].as_f64().unwrap_or_default(),
        );
    }
    out
}
