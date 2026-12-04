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
/// Your titles (`79 56 <n varint> n × <title u32> <m u8> m × (<category u8> <title u32>)`): the
/// ones you have, then the one worn in each category (1 Attack, 2 Defense, 3 Etc). As you log in.
pub const OP_TITLES: [u8; 2] = [0x79, 0x56];

/// Your combat power (`56 36 <combat power u64> <u64>`), as it changes: rising as your stats come in
/// at a login (104090, 112654, then 130377 for Nayel, Abyss Logs' figure). The second never moved in
/// the owner's logs (your best, it seems).
pub const OP_COMBAT_POWER: [u8; 2] = [0x56, 0x36];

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
