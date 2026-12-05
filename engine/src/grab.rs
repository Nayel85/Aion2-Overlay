//! A part of the screen as grey or colour spots, for the app's screen watchers (the duty board's, the
//! merchant's, the game's minimap's): Windows' own
//! copy of the screen (GDI), the part alone, shrunk as it is copied. A few milliseconds where
//! Electron's screen thumbnail took 400 whatever its size (the whole screen each time, 2026-12-04);
//! the game's picture in it as it shows (tried with the Journal open: its tabs as the screen had them).
//!
//! Answered `{"type": "grab", "id", "width", "height", "data": base64, row by row}`: a byte a spot
//! (grey), or four (red, green, blue, 255) when asked in colour; no `data` when the copy failed.

use serde_json::json;

use crate::{emit, event};

/// The screen's part `x, y, width, height` (in the screen's own pixels), shrunk to `out_width` x
/// `out_height`, in colour or grey, told back as `id`'s answer.
#[allow(clippy::too_many_arguments)]
pub fn answer(id: u64, x: i32, y: i32, width: i32, height: i32, out_width: i32, out_height: i32, colour: bool) {
    let data = (width > 0 && height > 0 && out_width > 0 && out_height > 0 && out_width * out_height <= 4_000_000)
        .then(|| copy(x, y, width, height, out_width, out_height))
        .flatten()
        .map(|bgra| {
            if colour {
                bgra.chunks_exact(4).flat_map(|p| [p[2], p[1], p[0], 255]).collect::<Vec<u8>>()
            } else {
                bgra.chunks_exact(4)
                    .map(|p| (0.114 * f32::from(p[0]) + 0.587 * f32::from(p[1]) + 0.299 * f32::from(p[2])).round() as u8)
                    .collect()
            }
        });
    emit(&event(
        "grab",
        json!({ "id": id, "width": out_width, "height": out_height, "data": data.map(|d| base64(&d)) }),
    ));
}

/// The part copied: blue, green, red and a byte more a spot, row by row.
#[cfg(windows)]
fn copy(x: i32, y: i32, width: i32, height: i32, out_width: i32, out_height: i32) -> Option<Vec<u8>> {
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleBitmap, CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC,
        GetDIBits, HALFTONE, ReleaseDC, SRCCOPY, SelectObject, SetStretchBltMode, StretchBlt,
    };
    use windows::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetThreadDpiAwarenessContext};

    unsafe {
        // The screen's own pixels, not a scaled display's (125% on the owner's: 3440 x 1440 shown as 2752 x 1152).
        let was = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let screen = GetDC(None);
        let memory = CreateCompatibleDC(Some(screen));
        let bitmap = CreateCompatibleBitmap(screen, out_width, out_height);
        let old = SelectObject(memory, bitmap.into());
        SetStretchBltMode(memory, HALFTONE);
        let copied = StretchBlt(memory, 0, 0, out_width, out_height, Some(screen), x, y, width, height, SRCCOPY).as_bool();
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: out_width,
                // Top row first.
                biHeight: -out_height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bgra = vec![0u8; (out_width * out_height * 4) as usize];
        let rows = if copied { GetDIBits(memory, bitmap, 0, out_height as u32, Some(bgra.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS) } else { 0 };
        SelectObject(memory, old);
        let _ = DeleteObject(bitmap.into());
        let _ = DeleteDC(memory);
        ReleaseDC(None, screen);
        SetThreadDpiAwarenessContext(was);
        (rows == out_height).then_some(bgra)
    }
}

#[cfg(not(windows))]
fn copy(_x: i32, _y: i32, _width: i32, _height: i32, _out_width: i32, _out_height: i32) -> Option<Vec<u8>> {
    None
}

fn base64(bytes: &[u8]) -> String {
    const ABC: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (u32::from(chunk[0]) << 16) | (u32::from(*chunk.get(1).unwrap_or(&0)) << 8) | u32::from(*chunk.get(2).unwrap_or(&0));
        for i in 0..4 {
            out.push(if i <= chunk.len() { ABC[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn base64_as_the_standard_writes_it() {
        assert_eq!(super::base64(b"Man"), "TWFu");
        assert_eq!(super::base64(b"Ma"), "TWE=");
        assert_eq!(super::base64(b"M"), "TQ==");
    }
}
