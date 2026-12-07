package com.serpsquad.agent;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RadialGradientPaint;
import java.awt.RenderingHints;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Line2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.concurrent.ConcurrentHashMap;
import javax.imageio.ImageIO;

/**
 * The application's icon: the robot from the Overview screen, seen from the
 * front, with the SERP Squad mark on its chest. Drawn here at whatever size is
 * asked for, so the taskbar, the tray, the shortcuts and the window all show
 * the same picture and each gets it sharp at its own size.
 *
 * The drawing is laid out on a 256 unit square. Below 48 pixels the robot is
 * drawn closer up (a larger head and chest, no arms), because the full figure
 * turns to mush at 16 to 32 pixels.
 */
final class AppIcon {
    private AppIcon() {}

    /** the sizes Windows asks an .ico for, small to large */
    static final int[] ICO_SIZES = { 16, 20, 24, 32, 40, 48, 64, 128, 256 };

    private static final ConcurrentHashMap<Integer, BufferedImage> CACHE = new ConcurrentHashMap<>();
    private static volatile BufferedImage mark;
    private static volatile boolean markTried;

    private static final Color BG_A = new Color(0x0C1233), BG_B = new Color(0x25114D);
    private static final Color SHELL_A = Color.WHITE, SHELL_B = new Color(0xC5C9EA);
    private static final Color DARK = new Color(0x12173A), PLATE = new Color(0x171C44);
    private static final Color STEEL = new Color(0x9499C8), ARM = new Color(0xB4B8DE);
    private static final Color CYAN = new Color(0x67E8F9), PINK = new Color(0xE879F9), PINK_LIGHT = new Color(0xF5D0FE);

    /** A copy, so a caller may draw on it. */
    static BufferedImage render(int size) {
        int s = Math.max(8, Math.min(1024, size));
        BufferedImage src = CACHE.computeIfAbsent(s, AppIcon::draw);
        BufferedImage out = new BufferedImage(s, s, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = out.createGraphics();
        g.drawImage(src, 0, 0, null);
        g.dispose();
        return out;
    }

    static byte[] png(int size) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        ImageIO.write(render(size), "png", o);
        return o.toByteArray();
    }

    /**
     * A Windows .ico holding every size in ICO_SIZES. The 256 pixel picture is
     * stored as PNG and the smaller ones as plain 32-bit bitmaps, which is the
     * form every part of Windows reads.
     */
    static byte[] ico() throws Exception {
        byte[][] images = new byte[ICO_SIZES.length][];
        int total = 6 + 16 * ICO_SIZES.length;
        for (int i = 0; i < ICO_SIZES.length; i++) { int s = ICO_SIZES[i]; images[i] = s >= 256 ? png(s) : dib(s == 32 || s == 40 || s == 48 ? crisp(render(s)) : render(s)); total += images[i].length; }
        ByteBuffer b = ByteBuffer.allocate(total).order(ByteOrder.LITTLE_ENDIAN);
        b.putShort((short) 0).putShort((short) 1).putShort((short) ICO_SIZES.length);      // reserved, type icon, how many
        int at = 6 + 16 * ICO_SIZES.length;
        for (int i = 0; i < ICO_SIZES.length; i++) {
            int s = ICO_SIZES[i];
            b.put((byte) (s >= 256 ? 0 : s)).put((byte) (s >= 256 ? 0 : s)).put((byte) 0).put((byte) 0);   // width, height (0 = 256), no palette, reserved
            b.putShort((short) 1).putShort((short) 32).putInt(images[i].length).putInt(at);                 // planes, bits, bytes, where
            at += images[i].length;
        }
        for (byte[] img : images) b.put(img);
        return b.array();
    }

    /**
     * A little sharper. The taskbar does not draw the size it needs: it takes
     * the 32 pixel picture (40 and 48 on a scaled-up screen) and shrinks it by
     * a quarter, which blurs the small mark on the chest. Sharpening those
     * three beforehand makes up for it.
     */
    private static BufferedImage crisp(BufferedImage src) {
        int w = src.getWidth(), h = src.getHeight();
        BufferedImage pre = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB_PRE);      // with colour scaled by opacity, so the clear corners add nothing
        Graphics2D g = pre.createGraphics();
        g.drawImage(src, 0, 0, null);
        g.dispose();
        float a = 0.22f;
        java.awt.image.ConvolveOp op = new java.awt.image.ConvolveOp(new java.awt.image.Kernel(3, 3, new float[] { 0, -a, 0, -a, 1 + 4 * a, -a, 0, -a, 0 }), java.awt.image.ConvolveOp.EDGE_NO_OP, null);
        BufferedImage sharp = op.filter(pre, new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB_PRE));
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        g = out.createGraphics();
        g.drawImage(sharp, 0, 0, null);
        g.dispose();
        /* the outline keeps the opacity it had: sharpening must not put a hard edge on the rounded corners */
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int o = src.getRGB(x, y) >>> 24; if (o < 255) out.setRGB(x, y, src.getRGB(x, y)); }
        return out;
    }

    /** One picture as an icon bitmap: header, the pixels bottom row first as blue, green, red, alpha, then the one-bit mask. */
    private static byte[] dib(BufferedImage img) {
        int w = img.getWidth(), h = img.getHeight(), maskRow = ((w + 31) / 32) * 4;
        ByteBuffer b = ByteBuffer.allocate(40 + w * h * 4 + maskRow * h).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(40).putInt(w).putInt(h * 2).putShort((short) 1).putShort((short) 32).putInt(0).putInt(w * h * 4 + maskRow * h).putInt(0).putInt(0).putInt(0).putInt(0);
        for (int y = h - 1; y >= 0; y--) for (int x = 0; x < w; x++) b.putInt(img.getRGB(x, y));      // ARGB as a little-endian int is B, G, R, A
        for (int y = h - 1; y >= 0; y--) {
            byte[] row = new byte[maskRow];
            for (int x = 0; x < w; x++) if ((img.getRGB(x, y) >>> 24) == 0) row[x / 8] |= (byte) (0x80 >> (x % 8));
            b.put(row);
        }
        return b.array();
    }

    private static BufferedImage mark() {
        if (!markTried) {
            synchronized (AppIcon.class) {
                if (!markTried) {
                    try (InputStream in = AppIcon.class.getResourceAsStream("/icon/mark.png")) { if (in != null) mark = ImageIO.read(in); }
                    catch (Exception ignored) { /* the robot is drawn without it */ }
                    markTried = true;
                }
            }
        }
        return mark;
    }

    /** The mark at w pixels: halved step by step, because one large reduction leaves it jagged. */
    private static BufferedImage markAt(int w) {
        BufferedImage m = mark();
        if (m == null || w < 2) return null;
        BufferedImage cur = m;
        while (cur.getWidth() / 2 >= w) cur = resize(cur, cur.getWidth() / 2);
        return cur.getWidth() == w ? cur : resize(cur, w);
    }

    private static BufferedImage resize(BufferedImage src, int w) {
        BufferedImage out = new BufferedImage(w, w, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.drawImage(src, 0, 0, w, w, null);
        g.dispose();
        return out;
    }

    private static RoundRectangle2D rr(double x, double y, double w, double h, double r) { return new RoundRectangle2D.Double(x, y, w, h, r * 2, r * 2); }

    private static BufferedImage draw(int size) {
        boolean close = size < 48;                // the close-up: head and chest only
        BufferedImage img = new BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        double k = size / 256.0;
        g.scale(k, k);

        /* the tile: the night sky of the Overview screen */
        RoundRectangle2D tile = rr(0, 0, 256, 256, close ? 52 : 58);
        g.setPaint(new GradientPaint(0, 0, BG_A, 256, 256, BG_B));
        g.fill(tile);
        g.setClip(tile);
        g.setPaint(new RadialGradientPaint(128f, 262f, 170f, new float[] { 0f, 1f }, new Color[] { new Color(0xC0, 0x26, 0xD3, 110), new Color(0xC0, 0x26, 0xD3, 0) }));
        g.fill(new Ellipse2D.Double(-42, 92, 340, 340));

        /* where things sit, full figure or close-up */
        double headX = close ? 34 : 60, headY = close ? 30 : 42, headW = close ? 188 : 136, headH = close ? 108 : 82, headR = close ? 50 : 39;
        double bodyX = close ? 26 : 62, bodyY = close ? 150 : 138, bodyW = close ? 204 : 132, bodyR = close ? 44 : 36;
        double plate = close ? 100 : 92;         // the chest plate is a square of this side
        double plateY = close ? 158 : 152;

        if (!close) {
            /* arms, behind the body */
            g.setColor(ARM);
            g.fill(rr(30, 150, 40, 130, 20));
            g.fill(rr(186, 150, 40, 130, 20));
            /* antenna */
            g.setStroke(new BasicStroke(7f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            g.draw(new Line2D.Double(128, 26, 128, 44));
            g.setColor(PINK);
            g.fill(new Ellipse2D.Double(118, 8, 20, 20));
        } else {
            g.setColor(ARM);
            g.setStroke(new BasicStroke(12f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            g.draw(new Line2D.Double(128, 14, 128, 32));
            g.setColor(PINK);
            g.fill(new Ellipse2D.Double(112, -4, 32, 32));
        }

        /* neck, then the body with its chest plate */
        g.setColor(STEEL);
        g.fill(rr(128 - 18, headY + headH - 6, 36, 24, 6));
        g.setPaint(new GradientPaint((float) bodyX, (float) bodyY, SHELL_A, (float) (bodyX + bodyW), 256f, SHELL_B));
        g.fill(rr(bodyX, bodyY, bodyW, 200, bodyR));
        g.setColor(PLATE);
        g.fill(rr(128 - plate / 2, plateY, plate, plate, close ? 20 : 18));

        /* ears */
        double earY = headY + headH / 2, earR = close ? 20 : 15;
        for (double ex : new double[] { headX - 2, headX + headW + 2 }) {
            g.setColor(DARK);
            g.fill(new Ellipse2D.Double(ex - earR, earY - earR, earR * 2, earR * 2));
            if (!close) {
                g.setColor(PINK);
                g.setStroke(new BasicStroke(4f));
                g.draw(new Ellipse2D.Double(ex - 8, earY - 8, 16, 16));
            }
        }

        /* the head, its visor and the eyes */
        g.setPaint(new GradientPaint((float) headX, (float) headY, SHELL_A, (float) (headX + headW), (float) (headY + headH), SHELL_B));
        g.fill(rr(headX, headY, headW, headH, headR));
        double vx = headX + headW * 0.12, vy = headY + headH * 0.2, vw = headW * 0.76, vh = headH * 0.6;
        g.setColor(DARK);
        g.fill(rr(vx, vy, vw, vh, vh / 2));
        double eyeW = close ? 24 : 15, eyeH = close ? 36 : 25, gap = close ? 30 : 21;
        g.setColor(CYAN);
        g.fill(rr(128 - gap - eyeW / 2, vy + (vh - eyeH) / 2, eyeW, eyeH, eyeW / 2));
        g.fill(rr(128 + gap - eyeW / 2, vy + (vh - eyeH) / 2, eyeW, eyeH, eyeW / 2));
        if (!close) {
            g.setColor(PINK_LIGHT);
            g.fill(new Ellipse2D.Double(headX - 2 - 2.6, earY - 2.6, 5.2, 5.2));
            g.fill(new Ellipse2D.Double(headX + headW + 2 - 2.6, earY - 2.6, 5.2, 5.2));
        }
        g.setClip(null);
        g.setColor(new Color(0xB4, 0xAE, 0xFF, 70));
        g.setStroke(new BasicStroke(3f));
        g.draw(rr(1.5, 1.5, 253, 253, (close ? 52 : 58) - 1.5));
        g.dispose();

        /* the mark on the chest, placed in whole pixels so it stays sharp */
        double inner = plate * (close ? 0.84 : 0.8);
        int mw = (int) Math.round(inner * k);
        BufferedImage m = markAt(mw);
        if (m != null) {
            Graphics2D g2 = img.createGraphics();
            g2.setClip(new RoundRectangle2D.Double(0, 0, size, size, (close ? 52 : 58) * 2 * k, (close ? 52 : 58) * 2 * k));
            int mx = (int) Math.round(128 * k - mw / 2.0), my = (int) Math.round((plateY + (plate - inner) / 2) * k);
            g2.drawImage(m, mx, my, null);
            g2.dispose();
        }
        return img;
    }
}
