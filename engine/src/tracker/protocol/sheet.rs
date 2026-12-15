//! Your character sheet, as the game sends it to you alone: every stat, your skills' levels and
//! specialities, your titles, your Daevanion genus lines (in the collection, `pets.rs`). What an
//! export for a build optimizer (aion2lab.dev) is made of. Read against Abyss Logs' export of the
//! same moment (the owner's 2026-12-03 login, Nayel): every stat, skill, speciality, title and
//! genus line the same.

use super::*;

/// Every stat of yours, totals as the sheet shows them (`49 36 00 00 <n varint> n × (<stat u16>
/// <value i32>) <8 bytes>`): on every zone entry, right after `33 36`. Values are the game's raw
/// ones (a percent ×100: 854 for 8.54%).
pub const OP_ALL_STATS: [u8; 2] = [0x49, 0x36];
/// Your skills (`00 51 <n u8> n × (<kind u8> <skill u32> <level u8> <base level u8> <9 bytes>)`, a
/// kind 5 one a byte more): on every zone entry.
pub const OP_SKILLS: [u8; 2] = [0x00, 0x51];
/// Your skills' specialities (`00 39 <n u8> n × (<skill u32> <m u8> m × (<slot u8> <speciality
/// u32>))`, 0 for a slot left empty): on every zone entry.
pub const OP_SPECIALITIES: [u8; 2] = [0x00, 0x39];
/// A speciality set as you pick it (`07 39 <skill u32> <m u8> m × (<slot u8> <speciality u32>)`):
/// the slots changed only, 0 for one emptied. Nayel's 2026-12-14 log: Skill 13100000's slot 1 set to
/// 13100010, then to 13100020, its slot 2 left as it was.
pub const OP_SPECIALITY_SET: [u8; 2] = [0x07, 0x39];
/// Your titles (`79 56 <n varint> n × <title u32> <m u8> m × (<category u8> <title u32>)`): the
/// ones you have, then the one worn in each category (1 Attack, 2 Defense, 3 Etc). As you log in.
pub const OP_TITLES: [u8; 2] = [0x79, 0x56];

/// Your combat power (`56 36 <combat power u64> <u64>`), as it changes: rising as your stats come in
/// at a login (104090, 112654, then 130377 for Nayel, Abyss Logs' figure). The second never moved in
/// the owner's logs (your best, it seems).
pub const OP_COMBAT_POWER: [u8; 2] = [0x56, 0x36];

/// Your Daevanion boards' open nodes (`26 E2 <n u8> n × (<board u32> <m u8> m × <node u32>)`), as you
/// log in: never again until the next login (a node taken or given back tells only the points,
/// `2E E2`). Read against the official site's boards: one node off between two logins of Nayel
/// (2026-12-13), the one taken back (Attack Bonus +3, then Debilitating Mark +1).
pub const OP_DAEVANION_NODES: [u8; 2] = [0x26, 0xE2];
/// The points spent from each Daevanion pool (`2E E2 <n u8> n × (<pool u8> <points u16>)`): 1 the
/// four white boards', 2 Ariel's, 3 Azphel's. As you log in and with every node taken or given back
/// (384, 381 then 384 again, a Legend node of 3 points given back and taken again).
pub const OP_DAEVANION_POINTS: [u8; 2] = [0x2E, 0xE2];
/// The points each Daevanion pool earned from its crystals (`2F E2`, as `2E E2`), as one is used: the
/// white boards' 256 to 257 for the Daevanion Crystal Nayel bought and used (2026-12-15). At login,
/// the same list follows the points spent in `33 36` (`daevanion_earned_in_self`). The white boards
/// have `DAEVANION_BASE` more: Nayel 248 earned for 384 in all, Nayoul 190 for 326, Nayell 180 for 316.
pub const OP_DAEVANION_EARNED: [u8; 2] = [0x2F, 0xE2];
/// The skill profile switched to (`90 E2 00 00 02 <profile u8> 00 00`, 1 to 3): sent as you switch,
/// right before that profile's skills (`00 51`) and points (`05 51`); not at login. Nayel's
/// 2026-12-15 log: 1, 3, then 2.
pub const OP_SKILL_PROFILE: [u8; 2] = [0x90, 0xE2];
/// The skill points spent in the profile (`05 51 <n u8> n × (<pool u8> <points u16>)`): pool 2 the
/// stigmas' (Nayel's profiles 255, 249, 253: their stigma levels at 1/2/4/8 points a level, by 5).
pub const OP_SKILL_POINTS: [u8; 2] = [0x05, 0x51];
/// A skill's level as it changes (`13 38 01 <skill u32> <kind u8> <skill u32> <level u8> <base level
/// u8> <6 bytes>`): a stigma raised or reset, a piece worn. Nayel's 2026-12-15 log: Summon
/// Resurrection (17390000) reset, then raised 1 to 6, one each click.
pub const OP_SKILL_LEVEL: [u8; 2] = [0x13, 0x38];

/// Each board's open nodes: (board, nodes).
pub fn daevanion_nodes(frame: &[u8]) -> Option<Vec<(u32, Vec<u32>)>> {
    let b = body(frame, OP_DAEVANION_NODES)?;
    let n = *b.first()?;
    let mut pos = 1;
    let mut out = Vec::with_capacity(n as usize);
    for _ in 0..n {
        let board = u32_at(b, pos)?;
        let m = *b.get(pos + 4)? as usize;
        pos += 5;
        let nodes = (0..m).map(|i| u32_at(b, pos + 4 * i)).collect::<Option<Vec<_>>>()?;
        pos += 4 * m;
        out.push((board, nodes));
    }
    (pos == b.len() && n > 0).then_some(out)
}

/// A list of pools (`<n u8> n × (<pool u8> <points u16>)`, pools 1 to n in order) at `at`: the list
/// and where it ends.
fn pools_at(b: &[u8], at: usize) -> Option<(Vec<(u8, u16)>, usize)> {
    let n = *b.get(at)? as usize;
    if !(1..=8).contains(&n) {
        return None;
    }
    let out = (0..n)
        .map(|i| Some((*b.get(at + 1 + 3 * i)?, u16_at(b, at + 2 + 3 * i)?)))
        .collect::<Option<Vec<_>>>()?;
    out.iter().enumerate().all(|(i, (pool, _))| usize::from(*pool) == i + 1).then_some((out, at + 1 + 3 * n))
}

/// The points spent from each pool: (pool, points).
pub fn daevanion_points(frame: &[u8]) -> Option<Vec<(u8, u16)>> {
    let b = body(frame, OP_DAEVANION_POINTS)?;
    pools_at(b, 0).filter(|(_, end)| *end == b.len()).map(|(list, _)| list)
}

/// The points each pool earned from crystals, as one is used: (pool, points).
pub fn daevanion_earned(frame: &[u8]) -> Option<Vec<(u8, u16)>> {
    let b = body(frame, OP_DAEVANION_EARNED)?;
    pools_at(b, 0).filter(|(_, end)| *end == b.len()).map(|(list, _)| list)
}

/// The points spent and earned from crystals in `33 36`, as you enter the world: two lists of the
/// same five pools, one right after the other (Nayel's 2026-12-15 13:13: 386 then 256 for the white
/// boards). Five exactly: earlier in the record two lists of three read as pools too (382/255/0 then
/// 180/237/0), something else; the five held on all 33 records of the owner's three characters.
pub fn daevanion_in_self(frame: &[u8]) -> Option<(Vec<(u8, u16)>, Vec<(u8, u16)>)> {
    let b = body(frame, OP_SELF)?;
    (0..b.len()).find_map(|at| {
        let (spent, end) = pools_at(b, at).filter(|(l, _)| l.len() == 5)?;
        let (earned, _) = pools_at(b, end).filter(|(l, _)| l.len() == 5)?;
        Some((spent, earned))
    })
}

/// A skill's level changed: (skill, level, base level).
pub fn skill_level(frame: &[u8]) -> Option<(u32, u8, u8)> {
    let b = body(frame, OP_SKILL_LEVEL)?;
    let skill = u32_at(b, 1)?;
    (b.len() == 18 && b[0] == 1 && u32_at(b, 6)? == skill).then(|| (skill, b[10], b[11]))
}

/// The skill profile switched to (1 to 3).
pub fn skill_profile(frame: &[u8]) -> Option<u8> {
    let b = body(frame, OP_SKILL_PROFILE)?;
    (b.len() == 6 && b[2] == 2 && (1..=3).contains(&b[3])).then_some(b[3])
}

/// The skill points spent in the profile, by pool (2: the stigmas').
pub fn skill_points(frame: &[u8]) -> Option<Vec<(u8, u16)>> {
    let b = body(frame, OP_SKILL_POINTS)?;
    let n = *b.first()? as usize;
    let out = (0..n).map(|i| Some((*b.get(1 + 3 * i)?, u16_at(b, 2 + 3 * i)?))).collect::<Option<Vec<_>>>()?;
    (b.len() == 1 + 3 * n && n > 0).then_some(out)
}

pub fn combat_power(frame: &[u8]) -> Option<u64> {
    let b = body(frame, OP_COMBAT_POWER)?;
    u64_at(b, 0).filter(|v| (1..100_000_000).contains(v))
}

/// Every stat of yours: (stat, raw value).
pub fn all_stats(frame: &[u8]) -> Option<Vec<(u16, i32)>> {
    let b = body(frame, OP_ALL_STATS)?;
    let (n, ln) = varint(b, 2)?;
    let mut pos = 2 + ln;
    let mut out = Vec::with_capacity(n as usize);
    for _ in 0..n {
        out.push((u16_at(b, pos)?, u32_at(b, pos + 2)? as i32));
        pos += 6;
    }
    (!out.is_empty()).then_some(out)
}

#[derive(Debug, Clone, PartialEq)]
pub struct SkillLevel {
    pub skill: u32,
    pub level: u8,
    pub base_level: u8,
}

/// Your skills and their levels. A skill read past the end gives none at all.
pub fn skills(frame: &[u8]) -> Option<Vec<SkillLevel>> {
    let b = body(frame, OP_SKILLS)?;
    let n = *b.first()?;
    let mut pos = 1;
    let mut out = Vec::with_capacity(n as usize);
    for _ in 0..n {
        let kind = *b.get(pos)?;
        if kind != 1 && kind != 5 {
            return None;
        }
        out.push(SkillLevel { skill: u32_at(b, pos + 1)?, level: *b.get(pos + 5)?, base_level: *b.get(pos + 6)? });
        pos += 16 + usize::from(kind == 5);
    }
    (pos == b.len()).then_some(out)
}

/// Each skill's specialities: (skill, [(slot, speciality)]), empty slots left out.
pub fn specialities(frame: &[u8]) -> Option<Vec<(u32, Vec<(u8, u32)>)>> {
    let b = body(frame, OP_SPECIALITIES)?;
    let n = *b.first()?;
    let mut pos = 1;
    let mut out = Vec::with_capacity(n as usize);
    for _ in 0..n {
        let skill = u32_at(b, pos)?;
        let m = *b.get(pos + 4)?;
        pos += 5;
        let mut picked = Vec::new();
        for _ in 0..m {
            let (slot, speciality) = (*b.get(pos)?, u32_at(b, pos + 1)?);
            if speciality != 0 {
                picked.push((slot, speciality));
            }
            pos += 5;
        }
        out.push((skill, picked));
    }
    (pos == b.len()).then_some(out)
}

/// A speciality picked: (skill, [(slot, speciality)]), 0 for a slot emptied.
pub fn speciality_set(frame: &[u8]) -> Option<(u32, Vec<(u8, u32)>)> {
    let b = body(frame, OP_SPECIALITY_SET)?;
    let skill = u32_at(b, 0)?;
    let m = *b.get(4)?;
    let slots: Option<Vec<(u8, u32)>> = (0..usize::from(m)).map(|i| Some((*b.get(5 + i * 5)?, u32_at(b, 6 + i * 5)?))).collect();
    (5 + usize::from(m) * 5 == b.len()).then_some((skill, slots?))
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Titles {
    pub owned: Vec<u32>,
    /// (category, title): 1 Attack, 2 Defense, 3 Etc.
    pub worn: Vec<(u8, u32)>,
}

pub fn titles(frame: &[u8]) -> Option<Titles> {
    let b = body(frame, OP_TITLES)?;
    let (n, ln) = varint(b, 0)?;
    let mut pos = ln;
    let mut out = Titles::default();
    for _ in 0..n {
        out.owned.push(u32_at(b, pos)?);
        pos += 4;
    }
    let m = *b.get(pos)?;
    pos += 1;
    for _ in 0..m {
        out.worn.push((*b.get(pos)?, u32_at(b, pos + 1)?));
        pos += 5;
    }
    (pos == b.len()).then_some(out)
}

#[derive(Debug, Clone, PartialEq)]
pub struct GenusLine {
    pub slot: u8,
    /// 1 Common, 2 Rare, 3 Legend, 4 Unique, 5 Epic; 0 for an empty slot.
    pub grade: u8,
    /// 0 for an empty slot.
    pub stat: u16,
    pub value: i32,
    pub locked: bool,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Genus {
    /// 2 Cogni, 3 Fera, 4 Natura, 5 Varian, 6 Special.
    pub kind: u8,
    pub level: u8,
    /// Its presets: (preset, lines).
    pub presets: Vec<(u8, Vec<GenusLine>)>,
}

/// The Daevanion genus boards in the collection (`pets.rs`), after the crystals: `<n u8> n ×
/// (<kind u8> <kind u8> <level u8> <11 bytes> <presets u8> presets × (<preset u8> <lines u8>
/// lines × (<slot u8> <grade u8> <stat u16> <value i32> <4 bytes> <locked bit> <active bit>)))
/// <preset in use u8>`. The bits as an archive packs them: a byte read when the last one is spent,
/// eight flags in it, the first in its lowest bit.
pub(super) fn genus(b: &[u8], mut pos: usize) -> Option<(Vec<Genus>, u8)> {
    let mut bits = 0u8;
    let mut left = 0;
    let mut bit = |b: &[u8], pos: &mut usize| -> Option<bool> {
        if left == 0 {
            bits = *b.get(*pos)?;
            *pos += 1;
            left = 8;
        }
        let v = bits & 1 != 0;
        bits >>= 1;
        left -= 1;
        Some(v)
    };
    let n = *b.get(pos)?;
    pos += 1;
    let mut out = Vec::with_capacity(n as usize);
    for _ in 0..n {
        let (kind, level) = (*b.get(pos)?, *b.get(pos + 2)?);
        let presets = *b.get(pos + 14)?;
        pos += 15;
        let mut genus = Genus { kind, level, presets: Vec::new() };
        for _ in 0..presets {
            let (preset, lines) = (*b.get(pos)?, *b.get(pos + 1)?);
            pos += 2;
            let mut read = Vec::with_capacity(lines as usize);
            for _ in 0..lines {
                let (slot, grade, stat, value) = (*b.get(pos)?, *b.get(pos + 1)?, u16_at(b, pos + 2)?, u32_at(b, pos + 4)? as i32);
                pos += 12;
                let locked = bit(b, &mut pos)?;
                let active = bit(b, &mut pos)?;
                read.push(GenusLine { slot, grade, stat, value, locked, active });
            }
            genus.presets.push((preset, read));
        }
        out.push(genus);
    }
    let in_use = *b.get(pos)?;
    (pos + 1 == b.len() && (2..=6).contains(&out.first()?.kind)).then_some((out, in_use))
}
