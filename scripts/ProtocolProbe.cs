// Временная проверка №3. Зарегистрированная команда всегда передаёт --receive и один URI.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

internal static class ProtocolProbe {
    private const string Prefix = "dsh-reminder://open/";
    private const string App = "electron.app.DeepSeek Harness";
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly string Ticket = Path.Combine(Root, "ticket");
    private static readonly string Result = Path.Combine(Root, "result");
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", SetLastError=true)] private static extern bool AllowSetForegroundWindow(uint pid);

    // Не смотрим на чужие окна; интересует только принадлежность переднего окна известному процессу.
    private static bool IsFront(int pid) {
        uint owner;
        return GetWindowThreadProcessId(GetForegroundWindow(), out owner) != 0 && owner == (uint)pid;
    }

    // Только точная одноразовая метка в нижнем регистре, без query, фрагментов, ключей и путей.
    private static bool IsAddress(string raw) {
        Guid id;
        return raw.Length == Prefix.Length + 32 && raw.StartsWith(Prefix, StringComparison.Ordinal)
            && Guid.TryParseExact(raw.Substring(Prefix.Length), "N", out id) && id != Guid.Empty && raw == Prefix + id.ToString("N");
    }

    // Параметры ОС недоверенные. Сначала погашаем выданный отправителем билет под эксклюзивной блокировкой.
    private static int Receive(string uri) {
        if (!IsAddress(uri) || !File.Exists(Ticket)) return 2;
        int pid; long started, expires;
        using (var stream = new FileStream(Ticket, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) {
            if (stream.Length == 0 || stream.Length > 256) return 2;
            using (var r = new StreamReader(stream, System.Text.Encoding.UTF8, false, 256, true)) {
                if (r.ReadLine() != uri || !Int32.TryParse(r.ReadLine(), out pid) || pid <= 0 || !Int64.TryParse(r.ReadLine(), out started) || !Int64.TryParse(r.ReadLine(), out expires)) return 2;
            }
            var now = DateTime.UtcNow;
            if (expires < now.Ticks || expires > now.AddMinutes(2).Ticks) return 2;
            stream.SetLength(0);
        }
        string report = "RECEIVED: matching one-time argument";
        try {
            using (Process desktop = Process.GetProcessById(pid)) {
                if (desktop.StartTime.ToUniversalTime().Ticks != started || desktop.MainWindowHandle == IntPtr.Zero || !String.Equals(desktop.ProcessName, "DeepSeek Harness", StringComparison.OrdinalIgnoreCase)) return 3;
                if (IsFront(pid)) { report += "\nALREADY_FOREGROUND_AT_ACTIVATION"; return 0; }
                if (!AllowSetForegroundWindow((uint)pid)) { report += "\nGRANT_REFUSED: " + Marshal.GetLastWin32Error(); return 4; }
                report += "\nGRANT_ACCEPTED";
                using (var child = Process.Start(new ProcessStartInfo("dsh://open") { UseShellExecute = true })) { }
                for (int i = 0; i < 50; i++) {
                    if (IsFront(pid)) { report += "\nDESKTOP_FOREGROUND_OBSERVED"; return 0; }
                    Thread.Sleep(100);
                }
                report += "\nDESKTOP_FOREGROUND_NOT_OBSERVED"; return 5;
            }
        } finally { File.WriteAllText(Result + ".new", report); File.Move(Result + ".new", Result); }
    }

    // Берём только единственное окно по точному пути штатного исполняемого файла из контекста DSH.
    private static Process FindDesktop() {
        var path = Environment.GetEnvironmentVariable("DSH_NODE_EXECUTABLE");
        if (String.IsNullOrEmpty(path) || !Path.IsPathRooted(path) || !String.Equals(Path.GetFileName(path), "DeepSeek Harness.exe", StringComparison.OrdinalIgnoreCase)) return null;
        Process found = null;
        foreach (Process proc in Process.GetProcessesByName("DeepSeek Harness")) {
            bool matches = false;
            try { matches = proc.MainWindowHandle != IntPtr.Zero && String.Equals(proc.MainModule.FileName, path, StringComparison.OrdinalIgnoreCase); }
            catch (System.ComponentModel.Win32Exception) { } catch (InvalidOperationException) { }
            if (!matches) { proc.Dispose(); continue; }
            if (found != null) { proc.Dispose(); found.Dispose(); return null; }
            found = proc;
        }
        return found;
    }

    // Выдаёт билет лишь для одного согласованного баннера; не меняет ни чат, ни фокус при показе.
    private static int Send() {
        using (Process desktop = FindDesktop()) {
            if (desktop == null || File.Exists(Result)) return 3;
            var notifier = ToastNotificationManager.CreateToastNotifier(App);
            if (notifier.Setting != NotificationSetting.Enabled) return 3;
            var uri = Prefix + Guid.NewGuid().ToString("N");
            var xml = new XmlDocument();
            xml.LoadXml("<toast activationType='protocol' launch='"+uri+"' duration='long'><visual><binding template='ToastGeneric'><text>ТЕСТ DSH №3 — открыть DSH через протокол</text><text>Нажмите текст баннера из другого приложения. Чат пока не переключается.</text></binding></visual><audio silent='true'/></toast>");
            var toast = new ToastNotification(xml) { Tag = "test3", Group = "dr-probe" };
            Thread.Sleep(5000);
            var end = DateTimeOffset.UtcNow.AddSeconds(90); toast.ExpirationTime = end;
            using (var stream = new FileStream(Ticket, FileMode.CreateNew, FileAccess.Write, FileShare.None)) using (var w = new StreamWriter(stream)) {
                w.WriteLine(uri); w.WriteLine(desktop.Id); w.WriteLine(desktop.StartTime.ToUniversalTime().Ticks); w.WriteLine(end.UtcDateTime.Ticks);
            }
            try {
                Console.WriteLine("BEFORE_SHOW: Desktop foreground=" + IsFront(desktop.Id));
                notifier.Show(toast);
                while (DateTimeOffset.UtcNow < end.AddSeconds(6)) {
                    if (File.Exists(Result)) { Console.WriteLine(File.ReadAllText(Result)); return 0; }
                    Thread.Sleep(150);
                }
                Console.WriteLine("NO_ACTIVATION_RECEIPT"); return 0;
            } finally { File.Delete(Ticket); ToastNotificationManager.History.Remove(toast.Tag, toast.Group, App); }
        }
    }

    // --check никогда не посылает уведомление, не выдаёт билет и не открывает окно.
    [MTAThread] private static int Main(string[] args) {
        try {
            if (args.Length == 2 && args[0] == "--receive") return Receive(args[1]);
            if (args.Length == 1 && args[0] == "--send-test3") return Send();
            if (args.Length == 1 && args[0] == "--check") {
                string sample = Prefix + Guid.NewGuid().ToString("N");
                return IsAddress(sample) && !IsAddress(sample + "?cmd=x") && !IsAddress("dsh://open") && Receive(sample) == 2 ? 0 : 7;
            }
            return 2;
        } catch { return 8; }
    }
}
