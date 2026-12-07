package com.serpsquad.agent;

import java.awt.GraphicsEnvironment;
import java.awt.MenuItem;
import java.awt.PopupMenu;
import java.awt.SystemTray;
import java.awt.TrayIcon;
import java.awt.image.BufferedImage;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/**
 * The icon in the notification area (Windows) or menu bar (macOS). Closing the
 * application window does not stop the agent; this icon reopens the window,
 * pauses the agent, or quits it.
 */
final class Tray {
    private Tray() {}

    static BufferedImage icon(int size) { return AppIcon.render(size); }

    /** The icon at every size a notification area asks for, so a scaled-up screen gets a sharp one too. */
    private static java.awt.Image trayImage() {
        int[] sizes = { 16, 20, 24, 32, 40, 48, 64 };
        java.awt.Image[] all = new java.awt.Image[sizes.length];
        for (int i = 0; i < sizes.length; i++) all[i] = AppIcon.render(sizes[i]);
        return new java.awt.image.BaseMultiResolutionImage(all);
    }

    /** Returns true when the icon was installed. Never throws. */
    static boolean install(String tooltip, Runnable open, BooleanSupplier paused, Consumer<Boolean> setPaused, Runnable quit) {
        try {
            if (GraphicsEnvironment.isHeadless() || !SystemTray.isSupported()) return false;
            PopupMenu menu = new PopupMenu();
            MenuItem openItem = new MenuItem("Open SERP Squad Agent");
            openItem.addActionListener((e) -> open.run());
            menu.add(openItem);
            if (paused != null && setPaused != null) {
                MenuItem pauseItem = new MenuItem(paused.getAsBoolean() ? "Resume" : "Pause");
                pauseItem.addActionListener((e) -> { boolean now = !paused.getAsBoolean(); setPaused.accept(now); pauseItem.setLabel(now ? "Resume" : "Pause"); });
                menu.add(pauseItem);
            }
            menu.addSeparator();
            MenuItem quitItem = new MenuItem("Quit the agent");
            quitItem.addActionListener((e) -> quit.run());
            menu.add(quitItem);
            TrayIcon icon = new TrayIcon(trayImage(), tooltip, menu);
            icon.setImageAutoSize(true);
            icon.addActionListener((e) -> open.run());     // double-click on Windows
            SystemTray.getSystemTray().add(icon);
            return true;
        } catch (Throwable e) {
            return false;
        }
    }
}
