//! Your character sheet (protocol/sheet.rs): each part told to the app as it comes, whose it is
//! left to the app (the titles come before `33 36` says who you are).
//! Read by `Tracker::frame` (mod.rs), each message as the game sends it.

use super::*;

impl Tracker {
    /// Handles `op` if it is one of these messages: false when it is not.
    pub(super) fn sheet_frame(&mut self, op: [u8; 2], ts: i64, f: &[u8]) -> bool {
        match op {
            p::OP_ALL_STATS => {
                if let Some(stats) = p::all_stats(f) {
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "stats", "stats": stats }));
                }
            }
            p::OP_SKILLS => {
                if let Some(skills) = p::skills(f) {
                    let skills: Vec<Value> =
                        skills.iter().map(|s| json!({ "skill": s.skill, "level": s.level, "baseLevel": s.base_level })).collect();
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "skills", "skills": skills }));
                }
            }
            p::OP_SPECIALITIES => {
                if let Some(picked) = p::specialities(f) {
                    let picked: Vec<Value> = picked.iter().map(|(skill, slots)| json!({ "skill": skill, "slots": slots })).collect();
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "specialities", "specialities": picked }));
                }
            }
            p::OP_SPECIALITY_SET => {
                if let Some((skill, slots)) = p::speciality_set(f) {
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "speciality", "skill": skill, "slots": slots }));
                }
            }
            p::OP_COMBAT_POWER => {
                if let Some(value) = p::combat_power(f) {
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "combatPower", "value": value }));
                }
            }
            p::OP_TITLES => {
                if let Some(t) = p::titles(f) {
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "titles", "owned": t.owned, "worn": t.worn }));
                }
            }
            p::OP_DAEVANION_NODES => {
                if let Some(boards) = p::daevanion_nodes(f) {
                    let boards: Vec<Value> = boards.iter().map(|(board, nodes)| json!({ "board": board, "nodes": nodes })).collect();
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "daevanionNodes", "boards": boards }));
                }
            }
            p::OP_SKILL_LEVEL => {
                if let Some((skill, level, base)) = p::skill_level(f) {
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "skillLevel", "skill": skill, "level": level, "baseLevel": base }));
                }
            }
            p::OP_SKILL_PROFILE => {
                if let Some(profile) = p::skill_profile(f) {
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "skillProfile", "profile": profile }));
                }
            }
            p::OP_SKILL_POINTS => {
                if let Some(pools) = p::skill_points(f) {
                    let pools: Vec<Value> = pools.iter().map(|(pool, points)| json!([pool, points])).collect();
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "skillPoints", "spent": pools }));
                }
            }
            p::OP_DAEVANION_POINTS => {
                if let Some(pools) = p::daevanion_points(f) {
                    self.daevanion_points_at = ts;
                    tracing::info!("daevanion points {pools:?}");
                    let pools: Vec<Value> = pools.iter().map(|(pool, points)| json!([pool, points])).collect();
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "daevanionPoints", "spent": pools }));
                }
            }
            // Only right after `2E E2`: the opcode carries other pairs too.
            p::OP_DAEVANION_LEFT if ts - self.daevanion_points_at <= 50 => {
                // Its raw pair, to check the reading on another character (a friend's: 416 spent, 23 left told).
                tracing::info!("daevanion left pair: {} ({} ms after the points)", f.iter().map(|b| format!("{b:02x}")).collect::<String>(), ts - self.daevanion_points_at);
                if let Some(left) = p::daevanion_left(f) {
                    (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "daevanionLeft", "left": left }));
                }
            }
            _ => return false,
        }
        true
    }

    /// The genus boards of a collection just read.
    pub(super) fn sheet_genus(&mut self, ts: i64, boards: &[p::Genus], preset: u8) {
        let boards: Vec<Value> = boards
            .iter()
            .map(|g| {
                let presets: Vec<Value> = g
                    .presets
                    .iter()
                    .map(|(preset, lines)| {
                        let lines: Vec<Value> = lines
                            .iter()
                            .map(|l| json!({ "slot": l.slot, "grade": l.grade, "stat": l.stat, "value": l.value, "locked": l.locked, "active": l.active }))
                            .collect();
                        json!({ "preset": preset, "lines": lines })
                    })
                    .collect();
                json!({ "kind": g.kind, "level": g.level, "presets": presets })
            })
            .collect();
        (self.emit)(json!({ "type": "sheet", "ts": ts, "part": "genus", "preset": preset, "boards": boards }));
    }
}
