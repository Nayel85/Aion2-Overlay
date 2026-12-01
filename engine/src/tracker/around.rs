//! What is around you: where you are (your moves, the misread jumps left out), the objects in view the
//! overlay follows (Hidden Cubes, gathering spots): one list, told to the app as each comes and goes.
//! Methods of `Tracker` (mod.rs), called from its `frame` as the messages come.

use super::*;

/// After you arrive somewhere, the objects around come within this (a zone's load sends them at once).
const SETTLE_MS: i64 = 5_000;
/// Your place from the game's minimap is not taken this soon after an exact one (a cast, a gathering).
const SCREEN_AFTER_EXACT_MS: i64 = 1_000;
/// Your place from the game's minimap farther from the last exact one than this speed allows (game
/// units a second, flying or mounted with room to spare) and SCREEN_SLACK (the minimap read a little
/// off) is a misread: the picture matched somewhere else on the map (2026-12-01, the minimap looked
/// for where it no longer was put you across the zone while you gathered).
const SCREEN_SPEED: f32 = 6_000.0;
const SCREEN_SLACK: f32 = 2_000.0;

/// The objects in view the overlay follows.
#[derive(Clone, Copy, PartialEq, Debug)]
pub(super) enum Kind {
    /// A Hidden Cube (CUBE_TEMPLATES): sent once you are within about 100 m.
    Cube,
    /// A gathering spot (templates 1500000 up, one per resource).
    Spot,
}

impl Kind {
    pub(super) fn of(template: u32) -> Option<Kind> {
        if CUBE_TEMPLATES.contains(&template) {
            Some(Kind::Cube)
        } else if (1_500_000..1_501_000).contains(&template) {
            Some(Kind::Spot)
        } else {
            None
        }
    }

    pub(super) fn name(self) -> &'static str {
        match self {
            Kind::Cube => "cube",
            Kind::Spot => "spot",
        }
    }
}

/// An object in view: where (the map data's x, -y), how high, and when it (re)spawned (the server's clock).
#[derive(Clone, Debug)]
pub(super) struct InView {
    pub id: u32,
    pub template: u32,
    pub kind: Kind,
    pub position: [i64; 2],
    pub height: i64,
    pub created_ms: Option<u64>,
}

impl InView {
    fn json(&self) -> Value {
        json!({ "id": self.id, "kind": self.kind.name(), "template": self.template, "position": self.position, "height": self.height, "createdAt": self.created_ms })
    }
}

impl Tracker {
    /// The objects in view, as the overlay shows them.
    pub fn objects(&self) -> Value {
        let mut list: Vec<&InView> = self.in_view.values().collect();
        list.sort_by_key(|o| o.id);
        Value::Array(list.into_iter().map(InView::json).collect())
    }

    /// An object come into view (`objectIn`): one the overlay follows, kept.
    pub(super) fn object_in(&mut self, ts: i64, o: &p::ObjectSpawn) {
        let Some(kind) = Kind::of(o.template) else { return };
        let seen = InView { id: o.id, template: o.template, kind, position: [o.x.round() as i64, (-o.y).round() as i64], height: o.z.round() as i64, created_ms: o.created_ms };
        // A long session without removals is trimmed.
        if self.in_view.len() > 3000 {
            self.in_view.clear();
        }
        if self.in_view.insert(o.id, seen.clone()).is_none() && kind == Kind::Cube {
            tracing::info!("hidden cube {} (template {}) at {:.0}, {:.0}", o.id, o.template, o.x, o.y);
        }
        let mut ev = seen.json();
        ev["type"] = json!("objectIn");
        ev["ts"] = json!(ts);
        ev["world"] = json!(self.world_now());
        (self.emit)(ev);
    }

    /// An object gone from view (`objectOut`): `used` (04) a cube opened or a spot depleted, by you or
    /// anyone near; else out of range (01).
    pub(super) fn object_out(&mut self, ts: i64, id: u32, reason: u8) {
        let Some(o) = self.in_view.remove(&id) else { return };
        if o.kind == Kind::Cube {
            tracing::info!("hidden cube {id} gone (reason {reason})");
        }
        let mut ev = o.json();
        ev["type"] = json!("objectOut");
        ev["ts"] = json!(ts);
        ev["world"] = json!(self.world_now());
        ev["used"] = json!(reason == 4);
        (self.emit)(ev);
    }

    /// None in view any more (another zone, character): the list told empty.
    pub(super) fn clear_in_view(&mut self) {
        if !self.in_view.is_empty() {
            self.in_view.clear();
            (self.emit)(json!({ "type": "objects", "objects": [] }));
        }
    }

    /// You are at game (x, y): kept as the map data's (x, -y).
    pub(super) fn move_to(&mut self, ts: i64, x: f32, y: f32, exact: bool) {
        self.position = Some((x, -y));
        self.position_ms = ts;
        self.position_exact = exact;
        self.nearby_dirty = true;
        if exact {
            self.exact_place = Some((ts, (x, -y)));
            self.objects_view(ts);
        }
    }

    /// Where the game's minimap shows you (the app reads it off the screen), at the map data's (x, y):
    /// kept as your place as you walk, ride or fly, but not exact, so a fresh exact one is kept instead,
    /// and one too far from the last exact one for the time since is left out.
    pub fn screen_place(&mut self, ts: i64, x: f32, y: f32) {
        if self.position_exact && ts - self.position_ms < SCREEN_AFTER_EXACT_MS {
            return;
        }
        if let Some((at, (ex, ey))) = self.exact_place
            && (ex - x).hypot(ey - y) > SCREEN_SLACK + SCREEN_SPEED * ((ts - at).max(0) as f32 / 1000.0)
        {
            return;
        }
        self.position = Some((x, y));
        self.position_ms = ts;
        self.position_exact = false;
        self.nearby_dirty = true;
    }

    /// The zone you are in: the last loaded, else the one you were last in (the engine started again
    /// in the middle of a game: no zone load until you leave it).
    pub(super) fn world_now(&self) -> Option<u32> {
        self.world.or(self.store.world)
    }

    /// Where you surely are and the objects in view there (`objectsInView`): how far the game shows
    /// them, and the gathering map's points that are not there. Only a while after you arrived (the
    /// objects coming then), each 500 units moved or 10 s.
    fn objects_view(&mut self, ts: i64) {
        let (Some((x, y)), Some(world)) = (self.position, self.world_now()) else { return };
        if ts - self.arrived_ms < SETTLE_MS {
            return;
        }
        if let Some((at, (lx, ly))) = self.view_told {
            if ts - at < 10_000 && (lx - x).hypot(ly - y) < 500.0 {
                return;
            }
        }
        self.view_told = Some((ts, (x, y)));
        let objects: Vec<Value> = self.in_view.values().map(|o| json!({ "kind": o.kind.name(), "position": o.position })).collect();
        (self.emit)(json!({ "type": "objectsInView", "ts": ts, "world": world, "position": [x.round() as i64, y.round() as i64], "objects": objects }));
    }

    /// Game (x, y) is too far from your last place for the time since: a misread.
    pub(super) fn jump(&self, ts: i64, x: f32, y: f32) -> bool {
        let dt = ts - self.position_ms;
        let Some((px, py)) = self.position else { return false };
        dt < MAX_JUMP_MS && ((px - x).hypot(py + y)) > MAX_SPEED * (dt.max(50) as f32 / 1000.0)
    }

    pub fn nearby(&mut self) -> Value {
        self.nearby_dirty = false;
        let mut counts: HashMap<u32, u32> = HashMap::new();
        for code in self.visible.values() {
            *counts.entry(*code).or_default() += 1;
        }
        let mut monsters: Vec<(u32, u32)> = counts.into_iter().collect();
        monsters.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
        json!({
            // The zone you were last in while none is loaded (the engine started again in the middle of a game).
            "world": self.world_now(),
            "position": self.position.map(|(x, y)| [x.round() as i64, y.round() as i64]),
            "monsters": monsters.into_iter().map(|(npc, count)| json!({ "npc": npc, "count": count })).collect::<Vec<_>>(),
        })
    }
}
