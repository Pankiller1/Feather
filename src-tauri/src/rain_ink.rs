// WebKit can resolve the name of a supplemental macOS font but still paint
// Songti in a canvas. Render only the requested Han characters with Core Text.
// Keep the font local and send one 8-bit coverage plane to the rain stage.
use std::ffi::c_void;
use std::ptr;

const TILE: usize = 160;
const EM: f64 = 128.;
type Object = *const c_void;

#[repr(C)]
struct Point {
    x: f64,
    y: f64,
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFStringCreateWithCharacters(alloc: Object, chars: *const u16, count: isize) -> Object;
    fn CFRelease(obj: Object);
}

#[link(name = "CoreText", kind = "framework")]
extern "C" {
    fn CTFontCreateWithName(name: Object, size: f64, matrix: Object) -> Object;
    fn CTFontGetGlyphsForCharacters(
        font: Object,
        chars: *const u16,
        glyphs: *mut u16,
        n: isize,
    ) -> bool;
    fn CTFontDrawGlyphs(
        font: Object,
        glyphs: *const u16,
        points: *const Point,
        n: usize,
        ctx: Object,
    );
    fn CTFontGetAscent(font: Object) -> f64;
    fn CTFontGetDescent(font: Object) -> f64;
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGColorSpaceCreateDeviceGray() -> Object;
    fn CGBitmapContextCreate(
        data: *mut u8,
        width: usize,
        height: usize,
        bits: usize,
        stride: usize,
        space: Object,
        flags: u32,
    ) -> Object;
    fn CGContextSetGrayFillColor(ctx: Object, gray: f64, alpha: f64);
}

// All Create functions above return retained Core Foundation objects.
struct Owned(Object);
impl Drop for Owned {
    fn drop(&mut self) {
        unsafe { CFRelease(self.0) }
    }
}
fn owned(obj: Object) -> Option<Owned> {
    (!obj.is_null()).then_some(obj).map(Owned)
}

fn font() -> Option<Owned> {
    for family in ["STXingkaiSC-Light", "STKaitiSC-Regular"] {
        let name: Vec<_> = family.encode_utf16().collect();
        unsafe {
            let key = owned(CFStringCreateWithCharacters(
                ptr::null(),
                name.as_ptr(),
                name.len() as isize,
            ))?;
            let font = owned(CTFontCreateWithName(key.0, EM, ptr::null()))?;
            // A missing font can silently resolve to Helvetica.
            if CTFontGetGlyphsForCharacters(font.0, &('雨' as u16), &mut 0, 1) {
                return Some(font);
            }
        }
    }
    None
}

pub fn render(text: &str) -> Option<Vec<u8>> {
    if text.is_empty() || text.len() > 3 * 64 {
        return None;
    }
    let chars: Vec<_> = text.encode_utf16().collect();
    if chars.len() > 64 {
        return None;
    }
    let font = font()?;
    let width = TILE * chars.len();
    let mut pixels = vec![0; width * TILE];
    // The context borrows this fixed-size buffer until it is released. The
    // glyph and point slices passed to Core Text have the same length.
    unsafe {
        let space = owned(CGColorSpaceCreateDeviceGray())?;
        let ctx = owned(CGBitmapContextCreate(
            pixels.as_mut_ptr(),
            width,
            TILE,
            8,
            width,
            space.0,
            0,
        ))?;
        CGContextSetGrayFillColor(ctx.0, 1., 1.);
        let baseline = (TILE as f64 - CTFontGetAscent(font.0) + CTFontGetDescent(font.0)) / 2.;
        for (i, ch) in chars.iter().enumerate() {
            let mut glyph = 0;
            if CTFontGetGlyphsForCharacters(font.0, ch, &mut glyph, 1) {
                let point = Point {
                    x: (i * TILE) as f64 + (TILE as f64 - EM) / 2.,
                    y: baseline,
                };
                CTFontDrawGlyphs(font.0, &glyph, &point, 1, ctx.0);
            }
        }
    }
    Some(pixels)
}
