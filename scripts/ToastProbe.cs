// Локальная диагностика WinRT. Без аргументов не показывает баннер и не запускает DSH.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

internal static class ToastProbe {
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", SetLastError = true)] private static extern bool AllowSetForegroundWindow(uint pid);

    // В диагностике берём только единственное окно установленного DSH; не читаем заголовки окон или чаты.
    private static uint FindDesktop() {
        string exe = Environment.GetEnvironmentVariable("DSH_NODE_EXECUTABLE");
        if (String.IsNullOrEmpty(exe) || !Path.IsPathRooted(exe) || !String.Equals(Path.GetFileName(exe), "DeepSeek Harness.exe", StringComparison.OrdinalIgnoreCase)) return 0;
        uint found = 0;
        foreach (Process proc in Process.GetProcessesByName("DeepSeek Harness")) using (proc) {
            try {
                if (proc.MainWindowHandle == IntPtr.Zero || !String.Equals(proc.MainModule.FileName, exe, StringComparison.OrdinalIgnoreCase)) continue;
                if (found != 0) return 0;
                found = (uint)proc.Id;
            } catch (System.ComponentModel.Win32Exception) { } catch (InvalidOperationException) { }
        }
        return found;
    }

    // Проверяем только принадлежность переднего окна DSH, не идентифицируя другие приложения.
    private static bool DesktopIsForeground(uint desktop) {
        uint owner;
        return desktop != 0 && GetWindowThreadProcessId(GetForegroundWindow(), out owner) != 0 && owner == desktop;
    }

    // Передачу DSH права фокуса пробуем только в обработчике подтверждённого клика. Отказ Windows не обходим.
    private static void TryOpenDesktop(uint desktop) {
        if (desktop == 0 || FindDesktop() != desktop) { Console.WriteLine("DESKTOP: unavailable"); return; }
        if (DesktopIsForeground(desktop)) { Console.WriteLine("DESKTOP: already foreground at callback"); return; }
        if (!AllowSetForegroundWindow(desktop)) { Console.WriteLine("FOREGROUND_GRANT: refused, error=" + Marshal.GetLastWin32Error()); return; }
        Console.WriteLine("FOREGROUND_GRANT: accepted");
        using (Process launch = Process.Start(new ProcessStartInfo("dsh://open") { UseShellExecute = true })) { }
        for (int i = 0; i < 30; i++) {
            if (DesktopIsForeground(desktop)) { Console.WriteLine("DESKTOP: observed foreground after click"); return; }
            Thread.Sleep(100);
        }
        Console.WriteLine("DESKTOP: foreground not observed");
    }

    // Режимы #1 и #2 независимы. Без аргументов проверяются подписки, без показа и без запроса фокуса.
    [MTAThread]
    private static int Main(string[] args) {
        bool protocol = args.Length == 1 && args[0] == "--protocol";
        bool callback = args.Length == 1 && args[0] == "--callback";
        bool focusTest = args.Length == 1 && args[0] == "--focus-test";
        bool show = protocol || callback || focusTest;
        uint desktop = focusTest || !show ? FindDesktop() : 0;
        if (focusTest && desktop == 0) { Console.WriteLine("DESKTOP: no unique running window; no toast sent"); return 4; }
        if (args.Length != 0 && !show) return 2;
        const string app = "electron.app.DeepSeek Harness";
        string expected = protocol ? "dsh://open" : Guid.NewGuid().ToString("N");
        var xml = new XmlDocument();
        string title = focusTest ? "ТЕСТ DSH №2 — вывести окно DSH" : protocol ? "DSH: проверка прямого клика" : "ТЕСТ DSH №1 — метка клика";
        xml.LoadXml("<toast activationType='" + (protocol ? "protocol" : "foreground") + "' launch='" + expected + "' duration='long'><visual><binding template='ToastGeneric'><text>" + title + "</text><text>Нажмите текст, пока открыто другое приложение.</text></binding></visual><audio silent='true'/></toast>");
        var toast = new ToastNotification(xml) { Tag = "dr-test-" + Guid.NewGuid().ToString("N").Substring(0, 8), Group = "dr-probe" };
        using (var finished = new ManualResetEventSlim()) {
            var notifier = ToastNotificationManager.CreateToastNotifier(app);
            Windows.Foundation.TypedEventHandler<ToastNotification, object> activated = (s, e) => {
                var detail = e as ToastActivatedEventArgs;
                bool matches = detail != null && detail.Arguments == expected;
                Console.WriteLine(matches ? "ACTIVATED: matching argument" : "ACTIVATED: no matching argument");
                try { if (focusTest && matches) TryOpenDesktop(desktop); }
                catch (System.ComponentModel.Win32Exception ex) { Console.WriteLine("DESKTOP: launch failed, error=" + ex.NativeErrorCode); }
                finally { finished.Set(); }
            };
            Windows.Foundation.TypedEventHandler<ToastNotification, ToastFailedEventArgs> failed = (s, e) => {
                Console.WriteLine("FAILED: 0x{0:X8}", e.ErrorCode.HResult); finished.Set();
            };
            Windows.Foundation.TypedEventHandler<ToastNotification, ToastDismissedEventArgs> dismissed = (s, e) => Console.WriteLine("DISMISSED: " + e.Reason);
            toast.Activated += activated; toast.Failed += failed; toast.Dismissed += dismissed;
            bool posted = false;
            try {
                Console.WriteLine("HANDLERS: ready; notifier=" + notifier.Setting);
                if (!show) { Console.WriteLine("DRY RUN: unique Desktop window=" + (desktop != 0)); return 0; }
                if (notifier.Setting != NotificationSetting.Enabled) return 3;
                Thread.Sleep(5000);
                if (focusTest) Console.WriteLine("BEFORE_SHOW: Desktop foreground=" + DesktopIsForeground(desktop));
                toast.ExpirationTime = DateTimeOffset.Now.AddMinutes(2);
                notifier.Show(toast); posted = true;
                Console.WriteLine("SHOW returned; visibility and foreground are not established");
                for (int i = 0; i < 3; i++) {
                    if (finished.Wait(1000)) break;
                    bool found = false;
                    foreach (var item in ToastNotificationManager.History.GetHistory(app)) {
                        if (item.Tag == toast.Tag && item.Group == toast.Group) { found = true; break; }
                    }
                    Console.WriteLine("OWN_TAG_IN_HISTORY: " + found);
                }
                finished.Wait(60000);
                return 0;
            } finally {
                toast.Activated -= activated; toast.Failed -= failed; toast.Dismissed -= dismissed;
                if (posted) ToastNotificationManager.History.Remove(toast.Tag, toast.Group, app);
            }
        }
    }
}
