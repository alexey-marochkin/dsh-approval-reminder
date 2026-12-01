// Локальный WinRT-компонент: Host владеет чатами, этот процесс знает только непрозрачные метки.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Xml;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;
using Windows.UI.Notifications;
using ToastXml = Windows.Data.Xml.Dom.XmlDocument;

internal static class ReminderHost {
    const string Scheme = "dsh-reminder", Prefix = Scheme + "://open/", App = "electron.app.DeepSeek Harness";
    const string Group = "DshAprReminder1", Owner = "alexey-marochkin/dsh-approval-reminder:1", OwnerKey = "DSHReminderOwner";
    const string ClassRoot = "Software\\Classes\\" + Scheme;
    const int Capacity = 128, LineLimit = 32768, Timeout = 2000;
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    static readonly string Exe = typeof(ReminderHost).Assembly.Location;
    static readonly string Command = "\"" + Exe + "\" --receive \"%1\"";
    static readonly SecurityIdentifier User = WindowsIdentity.GetCurrent().User;
    static readonly int Session = Process.GetCurrentProcess().SessionId;

    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetNamedPipeServerProcessId(SafePipeHandle pipe, out uint pid);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetNamedPipeClientProcessId(SafePipeHandle pipe, out uint pid);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder path, ref int length);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr process, int info, out ProcessInfo value, int size, out int returned);
    [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr Exit, Peb, Affinity, Priority, Id, Parent; }

    // Читаем родителя из дескриптора живого процесса, а не из потенциально устаревшего снимка PID.
    static int Parent(Process p) {
        ProcessInfo info; int size;
        if (NtQueryInformationProcess(p.Handle, 0, out info, Marshal.SizeOf(typeof(ProcessInfo)), out size) != 0) throw new IOException();
        return checked((int)info.Parent.ToInt64());
    }

    // Проверяем полный путь к образу и сеанс; работает и между процессами разной разрядности.
    static string Image(Process p) {
        var path = new StringBuilder(32768); int n = path.Capacity;
        if (p.SessionId != Session || !QueryFullProcessImageName(p.Handle, 0, path, ref n) || p.HasExited) throw new IOException();
        return path.ToString();
    }

    // Собственный helper узнаём по фактическому процессу на другом конце канала, не по присланному PID.
    static bool PeerIsSelf(PipeStream pipe, bool serverPeer) {
        uint pid;
        if (!(serverPeer ? GetNamedPipeServerProcessId(pipe.SafePipeHandle, out pid) : GetNamedPipeClientProcessId(pipe.SafePipeHandle, out pid))) return false;
        using (var p = Process.GetProcessById(checked((int)pid))) return Same(Image(p), Exe);
    }

    // Для путей Windows используем регистронезависимое, но не лингвистическое сравнение.
    static bool Same(string a, string b) { return String.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

    // Нельзя открыть схему с произвольным токеном, параметрами, процентным кодированием или лишними аргументами.
    static bool Token(string s) {
        if (s == null || s.Length != 32 || s == "00000000000000000000000000000000") return false;
        foreach (char c in s) if (!(c >= '0' && c <= '9' || c >= 'a' && c <= 'f')) return false;
        return true;
    }

    // Возвращаем ровно метку опубликованного URI без нормализации внешнего ввода.
    static string Address(string uri) {
        if (uri == null || uri.Length != Prefix.Length + 32 || !uri.StartsWith(Prefix, StringComparison.Ordinal)) return null;
        string t = uri.Substring(Prefix.Length); return Token(t) ? t : null;
    }

    // Декодируем только канонический base64, строгий UTF-8 и допустимые для XML символы.
    static string Text(string b64, int max) {
        if (b64.Length > (max * 4 + 2) / 3 * 4) throw new FormatException();
        var b = Convert.FromBase64String(b64); if (Convert.ToBase64String(b) != b64) throw new FormatException();
        string s = Utf8.GetString(b); if (s.Length > max) throw new FormatException();
        return XmlConvert.VerifyXmlChars(s);
    }

    // Читаем только завершённую ASCII-строку. Неверный или слишком длинный хвост не накапливаем.
    static string Line(Stream stream, char[] buf) {
        int n = 0; bool invalid = false, cr = false;
        for (;;) {
            int c = stream.ReadByte(); if (c < 0) return null;
            if (c == 10) return new string(buf, 0, n) + (invalid ? "\u0000" : "");
            if (cr) invalid = true; cr = c == 13;
            if (cr) continue;
            if (n == buf.Length || c < 32 || c > 126) invalid = true;
            else if (!invalid) buf[n++] = (char)c;
        }
    }

    // Разные профили не перехватывают клики друг друга: мьютекс на пользователя, канал на образ и сеанс.
    static string PipeName() {
        using (var sha = SHA256.Create()) return "DSH.Reminder.1." + User.Value + "." + Session + "." + BitConverter.ToString(sha.ComputeHash(Utf8.GetBytes(Exe.ToUpperInvariant()))).Replace("-", "");
    }

    // Все IPC-операции ограничены временем: зависший получатель не удержит канал навсегда.
    static void WriteBytes(PipeStream pipe, byte[] bytes) {
        var op = pipe.WriteAsync(bytes, 0, bytes.Length);
        if (!op.Wait(Timeout)) throw new IOException();
    }

    // Фиксированный размер пакета, единый дедлайн на пакет в том числе при медленном вводе по байту.
    static byte[] ReadBytes(PipeStream pipe, int size) {
        var bytes = new byte[size]; int n = 0; var elapsed = Stopwatch.StartNew();
        while (n < size) {
            int ms = Timeout - (int)elapsed.ElapsedMilliseconds; if (ms <= 0) throw new IOException();
            var op = pipe.ReadAsync(bytes, n, size - n);
            if (!op.Wait(ms)) throw new IOException(); int count = op.Result;
            if (count == 0) throw new EndOfStreamException(); n += count;
        }
        return bytes;
    }

    // Отклоняем сетевые подключения и не выдаём права другим локальным пользователям.
    static NamedPipeServerStream Listen() {
        var acl = new PipeSecurity(); acl.SetAccessRuleProtection(true, false); acl.SetOwner(User);
        acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid, null), PipeAccessRights.FullControl, AccessControlType.Deny));
        acl.AddAccessRule(new PipeAccessRule(User, PipeAccessRights.FullControl, AccessControlType.Allow));
        return new NamedPipeServerStream(PipeName(), PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 128, 128, acl);
    }

    // Запущенный оболочкой получатель не читает реестр маршрутов чатов и не доверяет URI как адресу процесса.
    static int Receive(string uri) {
        string t = Address(uri); if (t == null) return 2;
        byte[] receipt;
        using (var pipe = new NamedPipeClientStream(".", PipeName(), PipeDirection.InOut, PipeOptions.Asynchronous, TokenImpersonationLevel.Identification)) {
            pipe.Connect(Timeout); if (!PeerIsSelf(pipe, true)) return 3;
            WriteBytes(pipe, Encoding.ASCII.GetBytes(t)); receipt = ReadBytes(pipe, 12);
            WriteBytes(pipe, new byte[]{1}); // Сервер не отсоединяет канал до получения квитанции клиентом.
        }
        int pid = BitConverter.ToInt32(receipt, 0); if (pid <= 0) return 3;
        using (var desktop = Process.GetProcessById(pid)) {
            string path = Image(desktop);
            if (desktop.StartTime.ToUniversalTime().Ticks != BitConverter.ToInt64(receipt, 4) || desktop.MainWindowHandle == IntPtr.Zero || !Same(Path.GetFileName(path), "DeepSeek Harness.exe")) return 3;
            using (var k = Registry.ClassesRoot.OpenSubKey(@"dsh\shell\open\command")) {
                if (k == null || !Same(k.GetValue("", null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string, "\"" + path + "\" \"%1\"")) return 3;
            }
            uint front; GetWindowThreadProcessId(GetForegroundWindow(), out front);
            if (front != (uint)pid && AllowSetForegroundWindow((uint)pid)) using (var launch = Process.Start(new ProcessStartInfo("dsh://open") { UseShellExecute = true })) { }
        }
        return 0;
    }

    // Реестр изменяем транзакционно. Ошибка/завершение процесса не оставляет частичный ключ.
    [DllImport("KtmW32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)] static extern SafeFileHandle CreateTransaction(IntPtr security, IntPtr uow, uint options, uint level, uint flags, uint timeout, string description);
    [DllImport("KtmW32.dll")] static extern bool CommitTransaction(SafeFileHandle tx);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode)] static extern int RegOpenKeyTransacted(IntPtr parent, string path, int options, int access, out SafeRegistryHandle key, SafeFileHandle tx, IntPtr ext);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode)] static extern int RegCreateKeyTransacted(IntPtr parent, string path, int reserved, string cls, int options, int access, IntPtr sa, out SafeRegistryHandle key, out int disposition, SafeFileHandle tx, IntPtr ext);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode)] static extern int RegDeleteKeyTransacted(IntPtr parent, string path, int access, int reserved, SafeFileHandle tx, IntPtr ext);
    static readonly IntPtr HKCU = new IntPtr(unchecked((int)0x80000001));
    static readonly string[] Branches = { "", @"\shell", @"\shell\open", @"\shell\open\command" };
    const int RegRead = 0x20019, RegWrite = 0x20006;

    // Открываем либо исключительно создаём конкретный ключ. При ошибке транзакция целиком откатится.
    static RegistryKey TxKey(string path, SafeFileHandle tx, bool create) {
        SafeRegistryHandle key; int result, disposition;
        if (create) {
            result = RegCreateKeyTransacted(HKCU, path, 0, null, 0, RegRead | RegWrite, IntPtr.Zero, out key, out disposition, tx, IntPtr.Zero);
            if (result == 0 && disposition != 1) { key.Dispose(); throw new IOException(); }
        } else result = RegOpenKeyTransacted(HKCU, path, 0, RegRead, out key, tx, IntPtr.Zero);
        if (result == 2 && !create) return null;
        if (result != 0) throw new IOException();
        return RegistryKey.FromHandle(key);
    }

    // Проверяем точный набор и значения каждого поля, включая все дочерние разделы. Чужое не удаляем.
    static bool Exact(RegistryKey k, int level) {
        if (k == null) return false;
        string[] names = level == 0 ? new[] { "", "URL Protocol", OwnerKey } : level == 3 ? new[] { "" } : new string[0];
        string[] values = level == 0 ? new[] { "URL:DSH Approval Reminder", "", Owner } : level == 3 ? new[] { Command } : new string[0];
        if (k.ValueCount != names.Length || k.SubKeyCount != (level == 3 ? 0 : 1)) return false;
        if (level != 3 && !Same(k.GetSubKeyNames()[0], new[] { "shell", "open", "command" }[level])) return false;
        for (int i = 0; i < names.Length; i++) if (k.GetValueKind(names[i]) != RegistryValueKind.String || (k.GetValue(names[i], null, RegistryValueOptions.DoNotExpandEnvironmentNames) as string) != values[i]) return false;
        return true;
    }

    // Не перекрываем ни системную схему, ни иной выбор приложения пользователем; при конфликте отказываем.
    static bool Competing() {
        using (var choice = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\" + Scheme + @"\UserChoice"))
        using (var machine = Registry.LocalMachine.OpenSubKey(ClassRoot)) return choice != null || machine != null;
    }

    // Идемпотентен только наш неизменённый ключ с этим самым exe; восстанавливается после crash той же версии.
    static bool Register(bool install) {
        if (install && Competing()) return false;
        using (var tx = CreateTransaction(IntPtr.Zero, IntPtr.Zero, 0, 0, 0, 5000, null)) {
            if (tx.IsInvalid) return false;
            bool exists; using (var root = TxKey(ClassRoot, tx, false)) exists = root != null;
            if (!exists) {
                if (!install) return true;
                using (var effective = Registry.ClassesRoot.OpenSubKey(Scheme)) if (effective != null) return false;
                for (int i = 0; i < Branches.Length; i++) using (var k = TxKey(ClassRoot + Branches[i], tx, true)) {
                    if (i == 0) { k.SetValue("", "URL:DSH Approval Reminder"); k.SetValue("URL Protocol", ""); k.SetValue(OwnerKey, Owner); }
                    if (i == 3) k.SetValue("", Command);
                }
            } else {
                for (int i = 0; i < Branches.Length; i++) using (var k = TxKey(ClassRoot + Branches[i], tx, false)) if (!Exact(k, i)) return false;
                if (!install) for (int i = Branches.Length - 1; i >= 0; i--) if (RegDeleteKeyTransacted(HKCU, ClassRoot + Branches[i], 0, 0, tx, IntPtr.Zero) != 0) return false;
            }
            return (!install || !Competing()) && CommitTransaction(tx);
        }
    }

    // Проверяем эффективный merged view ОС после регистрации до READY; не вызываем саму схему.
    static bool Effective() {
        if (Competing()) return false;
        for (int i = 0; i < Branches.Length; i++) using (var k = Registry.ClassesRoot.OpenSubKey(Scheme + Branches[i])) if (!Exact(k, i)) return false;
        return true;
    }

    sealed class Entry {
        internal string host, nonce, tag;
        internal long deadline;
        internal ToastNotification toast;
        internal Windows.Foundation.TypedEventHandler<ToastNotification, ToastFailedEventArgs> failed;
    }

    sealed class Server {
        readonly Process desktop, parent;
        readonly object gate = new object();
        readonly ManualResetEvent stopping = new ManualResetEvent(false);
        readonly BlockingCollection<string> output = new BlockingCollection<string>(512);
        readonly Dictionary<string, Entry> byHost = new Dictionary<string, Entry>(StringComparer.Ordinal);
        readonly Dictionary<string, Entry> byNonce = new Dictionary<string, Entry>(StringComparer.Ordinal);
        readonly Stopwatch clock = Stopwatch.StartNew();
        readonly ToastNotifier notifier;

        // Отправителю не нужен собственный AUMID; используем штатную идентичность уведомлений DSH.
        internal Server(Process d, Process p) { desktop = d; parent = p; notifier = ToastNotificationManager.CreateToastNotifier(App); }

        // Выход через ограниченную очередь: затор stdout не блокирует очистку при смерти Host.
        void Emit(string line) { if (!stopping.WaitOne(0) && !output.TryAdd(line)) stopping.Set(); }

        // Все фоновые работники прекращают жить при завершении серверного процесса.
        static Thread Worker(ThreadStart action) { var t = new Thread(action); t.IsBackground = true; t.Start(); return t; }

        // Отзываем обе метки перед любыми обращениями к WinRT, чтобы поздний клик не победил CLOSE.
        void Drop(Entry e) {
            byHost.Remove(e.host); byNonce.Remove(e.nonce); Hide(e);
        }

        // Удаляем обработчик и только свой короткий тег в истории данного приложения.
        void Hide(Entry e) {
            try { e.toast.Failed -= e.failed; } catch { }
            try { notifier.Hide(e.toast); } catch { }
            try { ToastNotificationManager.History.Remove(e.tag, Group, App); } catch { }
        }

        // SHOW не заменяет живую запись. Для Windows генерируем независимую метку, не переживающую повторный SHOW.
        void Show(string host, string silent, string title, string body) {
            if ((silent != "0" && silent != "1") || byHost.ContainsKey(host) || byHost.Count >= Capacity || notifier.Setting != NotificationSetting.Enabled) throw new FormatException();
            var e = new Entry { host = host, nonce = Guid.NewGuid().ToString("N"), deadline = clock.ElapsedMilliseconds + 86400000L };
            var xml = new ToastXml(); xml.LoadXml("<toast activationType='protocol' duration='long' launch='"+ Prefix + e.nonce +"'><visual><binding template='ToastGeneric'><text>"+SecurityElement.Escape(Text(title,160))+"</text><text>"+SecurityElement.Escape(Text(body,2048))+"</text></binding></visual>"+(silent == "1" ? "<audio silent='true'/>" : "")+"</toast>");
            e.tag = e.nonce.Substring(0,16); foreach (var active in byHost.Values) if (active.tag == e.tag) throw new IOException();
            e.toast = new ToastNotification(xml) { Tag = e.tag, Group = Group, ExpirationTime = DateTimeOffset.UtcNow.AddDays(1) };
            e.failed = delegate { lock(gate) { Entry live; if (!stopping.WaitOne(0) && byNonce.TryGetValue(e.nonce, out live) && live == e) { Drop(e); Emit("FAILED " + host); } } };
            byHost.Add(host,e); byNonce.Add(e.nonce,e);
            try { e.toast.Failed += e.failed; notifier.Show(e.toast); if (byNonce.ContainsKey(e.nonce)) Emit("SHOWN " + host); }
            catch { Drop(e); throw; }
        }

        // Квитанцию отдаём до обращений к WinRT: медленный Hide не задерживает право фонового окна.
        byte[] Accept(string nonce, out Entry clicked) {
            clicked = null;
            var receipt = new byte[12]; lock (gate) {
                Entry e; if (stopping.WaitOne(0) || parent.HasExited || desktop.HasExited || !byNonce.TryGetValue(nonce, out e)) return receipt;
                bool valid = e.deadline > clock.ElapsedMilliseconds;
                byHost.Remove(e.host); byNonce.Remove(e.nonce); clicked = e;
                if (!valid) return receipt;
                Emit("CLICK " + e.host); if (stopping.WaitOne(0)) return receipt;
                BitConverter.GetBytes(desktop.Id).CopyTo(receipt,0); BitConverter.GetBytes(desktop.StartTime.ToUniversalTime().Ticks).CopyTo(receipt,4);
                return receipt;
            }
        }

        // Один локальный duplex-канал. Ожидание соединения асинхронно и прерывается по STOP; битый клиент изолирован.
        void ListenLoop(NamedPipeServerStream pipe, IAsyncResult wait) {
            try {
                while (!stopping.WaitOne(0)) {
                    using (var handle = wait.AsyncWaitHandle) { if (WaitHandle.WaitAny(new WaitHandle[]{stopping,handle}) == 0) break; pipe.EndWaitForConnection(wait); }
                    Entry clicked = null;
                    try { if (PeerIsSelf(pipe, false)) { WriteBytes(pipe, Accept(Encoding.ASCII.GetString(ReadBytes(pipe,32)),out clicked)); ReadBytes(pipe,1); } } catch (Exception) { }
                    finally { if (clicked != null) Hide(clicked); }
                    pipe.Disconnect(); wait = pipe.BeginWaitForConnection(null,null);
                }
            } catch { stopping.Set(); }
        }

        // stdin не имеет побочных действий на неполной последней строке; при EOF или STOP отзываем все метки.
        void Input() {
            try { using (var input = new BufferedStream(Console.OpenStandardInput())) {
                var buffer = new char[LineLimit]; string line;
                while (!stopping.WaitOne(0) && (line = Line(input,buffer)) != null && line != "STOP") {
                    var a = line.Split(new[]{' '},6,StringSplitOptions.None); if (a.Length < 2 || !Token(a[1])) continue;
                    lock (gate) {
                        if (stopping.WaitOne(0)) break;
                        if (a[0] == "SHOW") try { if (a.Length != 5) throw new FormatException(); Show(a[1],a[2],a[3],a[4]); } catch { Emit("FAILED " + a[1]); }
                        else if (a[0] == "CLOSE" && a.Length == 2) { Entry e; if (byHost.TryGetValue(a[1],out e)) Drop(e); }
                    }
                }
            } } finally { stopping.Set(); }
        }

        // READY означает, что собственная регистрация проверена и ОС уже принимает соединения на этом канале.
        internal int Run() {
            bool installed = false;
            using (var pipe = Listen()) {
                try {
                    var wait = pipe.BeginWaitForConnection(null,null);
                    if (parent.HasExited || desktop.HasExited || !(installed = Register(true)) || !Effective()) return 4;
                    // После аварии старые баннеры могли уцелеть. Удаляем исключительно группу этого компонента.
                    ToastNotificationManager.History.RemoveGroup(Group, App);
                    Worker(delegate { try { foreach (var s in output.GetConsumingEnumerable()) { Console.Out.WriteLine(s); Console.Out.Flush(); } } catch { stopping.Set(); } });
                    Worker(delegate { ListenLoop(pipe,wait); }); Emit("READY");
                    Worker(delegate { try { Input(); } catch { stopping.Set(); } });
                    while (!stopping.WaitOne(500) && !parent.HasExited && !desktop.HasExited) lock (gate) {
                        foreach (var e in new List<Entry>(byHost.Values)) if (e.deadline <= clock.ElapsedMilliseconds) Drop(e);
                    }
                    return 0;
                } finally {
                    stopping.Set(); lock (gate) { foreach (var e in new List<Entry>(byHost.Values)) Drop(e); }
                    output.CompleteAdding();
                    if (installed) Register(false);
                }
            }
        }
    }

    // Только штатная цепочка Desktop -> дочерний DSH Host -> helper. Межпрофильный мьютекс удерживает главный поток.
    static int Serve(int pid) {
        if (!Console.IsInputRedirected || !Console.IsOutputRedirected) return 2;
        string path = Environment.GetEnvironmentVariable("DSH_NODE_EXECUTABLE");
        if (String.IsNullOrEmpty(path) || !Path.IsPathRooted(path) || !Same(Path.GetFileName(path), "DeepSeek Harness.exe")) return 2;
        using (var self = Process.GetCurrentProcess()) using (var parent = Process.GetProcessById(Parent(self))) using (var desktop = Process.GetProcessById(pid)) {
            if (pid != Parent(parent) || !Same(Image(desktop),path) || !Same(Image(parent),path) || parent.StartTime > self.StartTime || desktop.StartTime > parent.StartTime) return 3;
            var acl = new MutexSecurity(); acl.SetAccessRuleProtection(true,false); acl.SetOwner(User); acl.AddAccessRule(new MutexAccessRule(User,MutexRights.FullControl,AccessControlType.Allow));
            bool created; using (var mutex = new Mutex(false,@"Global\DSH.ApprovalReminder.1."+User.Value,out created,acl)) {
                try { if (!mutex.WaitOne(2500)) return 4; } catch (AbandonedMutexException) { }
                try { return new Server(desktop,parent).Run(); } finally { mutex.ReleaseMutex(); }
            }
        }
    }

    // Самопроверка намеренно только в памяти — не открывает схему, каналы, реестр, Desktop или уведомления.
    static int SelfTest() {
        const string t = "1234567890abcdef1234567890abcdef";
        if (Address(Prefix+t) != t || Address(Prefix+t.ToUpperInvariant()) != null || Address(Prefix+t+"?x") != null || Address(Prefix+t+"/") != null || Token(new string('0',32))) return 10;
        if (Text("",2048) != "" || Text("0KLQtdGB0YI=",160) != "Тест") return 11;
        foreach (string bad in new[]{"AA==","/w==","YQ=", "Y Q==", "YWJjZA=="}) { try { Text(bad,3); return 12; } catch (ArgumentException) { } catch (FormatException) { } catch (XmlException) { } }
        using (var stream = new MemoryStream(Encoding.ASCII.GetBytes("STOP\r\n123456\nSTOP"))) {
            var buf = new char[4]; if (Line(stream,buf) != "STOP" || Line(stream,buf) != "1234\0" || Line(stream,buf) != null) return 13;
        }
        return 0;
    }

    // Активатор не принимает пользовательских команд: только два фиксированных режима и отдельный сухой тест.
    [MTAThread] static int Main(string[] args) {
        try {
            if (args.Length == 1 && args[0] == "--self-test") return SelfTest();
            if (args.Length == 2 && args[0] == "--receive") return Receive(args[1]);
            int pid; if (args.Length == 2 && args[0] == "--serve" && Int32.TryParse(args[1],NumberStyles.None,CultureInfo.InvariantCulture,out pid) && pid > 0) return Serve(pid);
            return 2;
        } catch { return 1; }
    }
}
