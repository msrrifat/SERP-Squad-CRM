package com.serpsquad.agent;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.Base64;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Windows only: the application window is a Chrome (or Edge) window, and the
 * taskbar shows such a window under Chrome's own icon. Windows lets a window
 * say which application it belongs to and which icon stands for it (the
 * "application user model" properties of the window), so after the window has
 * opened a small PowerShell helper sets those on it: the agent's own identity,
 * its icon, and how to start it again when the button is pinned.
 *
 * Nothing is injected into Chrome and Chrome's files are not touched; these
 * are the same window properties Chrome sets for itself. If the helper cannot
 * run on a computer (PowerShell locked down), the button keeps Chrome's icon
 * and everything else works as before.
 */
final class Taskbar {
    private Taskbar() {}

    static final String APP_ID = "SerpSquad.Agent";
    private static final AtomicBoolean running = new AtomicBoolean();

    /* C# 5, so that the compiler that comes with Windows PowerShell 5.1 takes it */
    private static final String CSHARP = String.join("\n",
        "using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;",
        "public static class SsTaskbar {",
        "  [StructLayout(LayoutKind.Sequential, Pack = 4)] public struct PKey { public Guid fmtid; public uint pid; }",
        "  [StructLayout(LayoutKind.Explicit, Size = 24)] public struct PVar { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }",
        "  [ComImport, Guid(\"886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]",
        "  public interface IPropertyStore {",
        "    [PreserveSig] int GetCount(out uint n);",
        "    [PreserveSig] int GetAt(uint i, out PKey k);",
        "    [PreserveSig] int GetValue(ref PKey k, out PVar v);",
        "    [PreserveSig] int SetValue(ref PKey k, ref PVar v);",
        "    [PreserveSig] int Commit();",
        "  }",
        "  [DllImport(\"shell32.dll\")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore store);",
        "  [DllImport(\"ole32.dll\")] static extern int PropVariantClear(ref PVar v);",
        "  delegate bool EnumProc(IntPtr h, IntPtr l);",
        "  [DllImport(\"user32.dll\")] static extern bool EnumWindows(EnumProc f, IntPtr l);",
        "  [DllImport(\"user32.dll\")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);",
        "  [DllImport(\"user32.dll\")] static extern bool IsWindowVisible(IntPtr h);",
        "  [DllImport(\"user32.dll\", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);",
        "  [DllImport(\"user32.dll\")] static extern IntPtr GetWindow(IntPtr h, uint cmd);",
        "  static Guid Fmt = new Guid(\"9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3\");",
        "  static string Get(IPropertyStore s, uint pid) {",
        "    PKey k = new PKey(); k.fmtid = Fmt; k.pid = pid; PVar v;",
        "    if (s.GetValue(ref k, out v) != 0) return \"\";",
        "    string r = (v.vt == 31 && v.p != IntPtr.Zero) ? Marshal.PtrToStringUni(v.p) : \"\";",
        "    PropVariantClear(ref v); return r == null ? \"\" : r;",
        "  }",
        "  static int Set(IPropertyStore s, uint pid, string val) {",
        "    PKey k = new PKey(); k.fmtid = Fmt; k.pid = pid; PVar v = new PVar(); v.vt = 31; v.p = Marshal.StringToCoTaskMemUni(val);",
        "    int hr = s.SetValue(ref k, ref v); if (hr == 0) hr = s.Commit();",
        "    PropVariantClear(ref v); return hr;",
        "  }",
        "  static List<IntPtr> Windows(uint[] pids) {",
        "    List<IntPtr> found = new List<IntPtr>();",
        "    EnumWindows(delegate(IntPtr h, IntPtr l) {",
        "      uint pid; GetWindowThreadProcessId(h, out pid);",
        "      if (Array.IndexOf(pids, pid) < 0 || !IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;",
        "      StringBuilder c = new StringBuilder(80); GetClassName(h, c, 80);",
        "      if (c.ToString().StartsWith(\"Chrome_WidgetWin\")) found.Add(h);",
        "      return true;",
        "    }, IntPtr.Zero);",
        "    return found;",
        "  }",
        "  // windows seen, windows newly set, windows that already carried it; then what the first window says now",
        "  public static string Brand(uint[] pids, string id, string icon, string cmd, string name) {",
        "    int seen = 0, set = 0, had = 0; string now = \"\";",
        "    foreach (IntPtr h in Windows(pids)) {",
        "      IPropertyStore s; Guid iid = typeof(IPropertyStore).GUID;",
        "      if (SHGetPropertyStoreForWindow(h, ref iid, out s) != 0 || s == null) continue;",
        "      seen++;",
        "      try {",
        "        if (Get(s, 5) == id && Get(s, 3) == icon) { had++; }",
        "        else { int hr = Set(s, 5, id); hr |= Set(s, 3, icon); hr |= Set(s, 2, cmd); hr |= Set(s, 4, name); if (hr == 0) set++; }",
        "        if (now.Length == 0) now = Get(s, 5) + \"|\" + Get(s, 3);",
        "      } finally { Marshal.ReleaseComObject(s); }",
        "    }",
        "    return seen + \" \" + set + \" \" + had + \" \" + now;",
        "  }",
        "}");

    private static String q(String s) { return "'" + s.replace("'", "''") + "'"; }

    /** The script: find the application window by the profile folder its browser was started with, and set the properties until they stay. */
    static String script(Path profile, String appId, Path icon, String relaunch, String name) {
        return String.join("\n",
            "$ErrorActionPreference = 'Stop'",
            "$dir = " + q(profile.toAbsolutePath().toString()),
            "$id = " + q(appId),
            "$ico = " + q(icon.toAbsolutePath() + ",0"),
            "$cmd = " + q(relaunch),
            "$name = " + q(name),
            "Add-Type -TypeDefinition @'",
            CSHARP,
            "'@",
            "$end = (Get-Date).AddSeconds(45); $steady = 0; $last = '0 0 0'",
            "while ((Get-Date) -lt $end) {",
            "  $ids = @(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($dir) -and -not $_.CommandLine.Contains('--type=') } | ForEach-Object { [uint32]$_.ProcessId })",
            "  if ($ids.Count -gt 0) {",
            "    $last = [SsTaskbar]::Brand([uint32[]]$ids, $id, $ico, $cmd, $name)",
            "    $p = $last.Split(' ')",
            "    if ([int]$p[0] -gt 0 -and [int]$p[1] -eq 0 -and [int]$p[2] -gt 0) { $steady++ } else { $steady = 0 }",
            "  }",
            "  if ($steady -ge 4) { break }",
            "  Start-Sleep -Milliseconds 1200",
            "}",
            "Write-Output ('taskbar ' + $last)",
            "");
    }

    /** How Windows starts the agent again from a pinned button. */
    private static String relaunch(Config cfg, boolean demo) {
        Path vbs = cfg.home.resolve(Shortcuts.NAME + ".vbs");
        if (!demo && Files.isRegularFile(vbs)) return "wscript.exe \"" + vbs.toAbsolutePath() + "\"";
        String java = ProcessHandle.current().info().command().orElse("java");
        String jar = "serpsquad-agent.jar";
        try {
            Path self = Paths.get(Taskbar.class.getProtectionDomain().getCodeSource().getLocation().toURI());
            if (Files.isRegularFile(self)) jar = self.toAbsolutePath().toString();
        } catch (Exception ignored) { /* the plain name */ }
        return "\"" + java + "\" -jar \"" + jar + "\"" + (demo ? " demo" : "");
    }

    /** After the application window was opened. Returns at once; the work happens on its own thread. */
    static void brand(Config cfg, Path profile, boolean demo) {
        if (!Shortcuts.isWindows() || !running.compareAndSet(false, true)) return;
        Thread t = new Thread(() -> {
            try {
                Path icon = cfg.home.resolve("agent.ico");
                if (!Files.isRegularFile(icon)) {
                    icon = cfg.dataDir().resolve("agent.ico");
                    Files.createDirectories(cfg.dataDir());
                    Files.write(icon, AppIcon.ico());
                }
                String out = run(script(profile, demo ? APP_ID + ".Demo" : APP_ID, icon, relaunch(cfg, demo), demo ? Shortcuts.NAME + " (demo)" : Shortcuts.NAME), 75);
                String line = Arrays.stream(out.split("\\R")).filter((l) -> l.startsWith("taskbar ")).findFirst().orElse("");
                String[] p = line.split(" ");
                boolean ok = p.length >= 4 && !"0".equals(p[1]) && (!"0".equals(p[2]) || !"0".equals(p[3]));
                if (ok) Log.info("The application window's taskbar button now shows the agent's own icon.");
                else Log.info("The taskbar button of the application window keeps the browser's icon on this computer" + (line.isEmpty() ? " (the helper could not run)." : " (no window was found to set it on)."));
            } catch (Throwable e) {
                Log.info("The taskbar button of the application window keeps the browser's icon on this computer: " + e.getClass().getSimpleName());
            } finally {
                running.set(false);
            }
        }, "taskbar-icon");
        t.setDaemon(true);
        t.start();
    }

    /** Run a script in Windows PowerShell and return what it printed. Handed over encoded, so no quoting can go wrong. */
    static String run(String script, int seconds) throws Exception {
        String encoded = Base64.getEncoder().encodeToString(script.getBytes(StandardCharsets.UTF_16LE));
        Process p = new ProcessBuilder("powershell", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded).redirectErrorStream(true).start();
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        Thread reader = new Thread(() -> { try (InputStream in = p.getInputStream()) { in.transferTo(buf); } catch (Exception ignored) { /* whatever arrived */ } });
        reader.setDaemon(true);
        reader.start();
        if (!p.waitFor(seconds, TimeUnit.SECONDS)) p.destroyForcibly();
        reader.join(3000);
        return buf.toString(StandardCharsets.UTF_8);
    }
}
