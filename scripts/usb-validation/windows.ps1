# What Windows knows about USB devices and serial ports, as one line of JSON. It only reads: nothing is installed,
# changed, opened for data or sent to a device.
#   -Days N    how far back the plug-and-play log is read
#   -Watch     afterwards one more line for every change, until the program is stopped
#   -Parent N  with -Watch: end by itself as soon as the process N is gone
param([int]$Days = 14, [switch]$Watch, [int]$Parent = 0)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
/// The state of every socket, asked from the USB hubs themselves. A hub notices a device before Windows knows what it is.
public static class NbHubs {
  [StructLayout(LayoutKind.Sequential)] struct IfData { public int size; public Guid guid; public int flags; public IntPtr reserved; }
  [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(ref Guid g, IntPtr e, IntPtr w, int f);
  [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInterfaces(IntPtr h, IntPtr d, ref Guid g, int i, ref IfData r);
  [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr h, ref IfData d, IntPtr buffer, int size, out int needed, IntPtr info);
  [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFile(string n, uint a, uint s, IntPtr x, uint c, uint f, IntPtr t);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(IntPtr h, uint code, byte[] i, int il, byte[] o, int ol, out int got, IntPtr v);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static readonly string[] States = { "nothing connected", "connected", "connected, but it could not be identified", "general failure", "too much current", "not enough power", "not enough bandwidth", "too many hubs", "in an old hub", "being identified", "being reset" };
  public static List<object[]> Ports() {
    var result = new List<object[]>();
    var g = new Guid("f18a0e88-c30c-11d0-8815-00a0c906bed8");
    var list = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);
    for (int n = 0; ; n++) {
      var d = new IfData(); d.size = Marshal.SizeOf(typeof(IfData));
      if (!SetupDiEnumDeviceInterfaces(list, IntPtr.Zero, ref g, n, ref d)) break;
      int needed; SetupDiGetDeviceInterfaceDetail(list, ref d, IntPtr.Zero, 0, out needed, IntPtr.Zero);
      var p = Marshal.AllocHGlobal(needed); Marshal.WriteInt32(p, IntPtr.Size == 8 ? 8 : 6);
      string path = SetupDiGetDeviceInterfaceDetail(list, ref d, p, needed, out needed, IntPtr.Zero) ? Marshal.PtrToStringUni(new IntPtr(p.ToInt64() + 4)) : null;
      Marshal.FreeHGlobal(p);
      if (path == null) continue;
      var hub = CreateFile(path, 0x40000000, 2, IntPtr.Zero, 3, 0, IntPtr.Zero);
      if (hub.ToInt64() == -1) { result.Add(new object[] { path, 0, -1, "the hub could not be asked, error " + Marshal.GetLastWin32Error(), 0, 0, 0, null, null }); continue; }
      int got; var node = new byte[256];
      if (DeviceIoControl(hub, 0x220408, node, node.Length, node, node.Length, out got, IntPtr.Zero))
        for (int port = 1; port <= node[6]; port++) {
          var c = new byte[1024]; BitConverter.GetBytes(port).CopyTo(c, 0);
          if (!DeviceIoControl(hub, 0x220448, c, c.Length, c, c.Length, out got, IntPtr.Zero)) continue;
          int state = BitConverter.ToInt32(c, 31);
          var q = new byte[512]; BitConverter.GetBytes(port).CopyTo(q, 0);
          bool known = DeviceIoControl(hub, 0x220458, q, q.Length, q, q.Length, out got, IntPtr.Zero);
          int bits = known ? BitConverter.ToInt32(q, 8) : 0;
          result.Add(new object[] { path, port, state, state >= 0 && state < States.Length ? States[state] : "state " + state, (int)BitConverter.ToUInt16(c, 12), (int)BitConverter.ToUInt16(c, 14), (int)BitConverter.ToUInt16(c, 16), known ? (object)((bits & 1) != 0) : null, known ? (object)((bits & 8) != 0) : null });
        }
      CloseHandle(hub);
    }
    SetupDiDestroyDeviceInfoList(list);
    return result;
  }
}
'@

function Get-Sockets {
  @([NbHubs]::Ports() | ForEach-Object {
      # \\?\usb#root_hub30#5&1bad950f&0&0#{…} is the hub USB\ROOT_HUB30\5&1BAD950F&0&0
      $hub = (($_[0] -replace '^\\\\\?\\', '') -replace '#\{.*$', '').ToUpper() -replace '#', '\'
      $usb = $null; $revision = $null
      if ($_[4]) { $usb = '{0:X4}:{1:X4}' -f $_[4], $_[5]; $revision = '{0:X4}' -f $_[6] }
      [ordered]@{ hub = $hub; port = $_[1]; code = $_[2]; state = $_[3]; usb = $usb; revision = $revision; outside = $_[7]; typeC = $_[8] }
    })
}

$wanted = 'ProblemCode', 'Service', 'DriverInfPath', 'DriverVersion', 'DriverProvider', 'BusReportedDeviceDesc', 'Parent', 'LocationInfo', 'FirstInstallDate', 'LastArrivalDate', 'LastRemovalDate' | ForEach-Object { "DEVPKEY_Device_$_" }
function Get-Value($properties, $name) { ($properties | Where-Object { $_.KeyName -eq "DEVPKEY_Device_$name" -and $_.Type -ne 'Empty' }).Data }
function Get-Stamp($value) { if ($value) { ([datetime]$value).ToString('yyyy-MM-ddTHH:mm:ss') } }

# Every USB device and every serial port, also those that are not connected now. Each question for details takes 0.25 s,
# so they are asked only for what is connected, for ports and for the chip of the board. Not for all in one call: Windows
# then mixes the devices up.
function Get-Devices {
  @(Get-PnpDevice -ErrorAction SilentlyContinue | Where-Object { ($_.InstanceId -match '^USB\\' -and $_.InstanceId -notmatch '^USB\\ROOT') -or $_.Class -eq 'Ports' } | ForEach-Object {
      $detailed = $_.Present -or $_.Class -eq 'Ports' -or $_.InstanceId -match 'VID_303A'
      $p = if ($detailed) { Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName $wanted -ErrorAction SilentlyContinue }
      [ordered]@{
        id = $_.InstanceId; name = $_.FriendlyName; class = $_.Class; present = [bool]$_.Present; detailed = [bool]$detailed; status = $_.Status
        problem = [int](Get-Value $p 'ProblemCode'); service = Get-Value $p 'Service'; driver = Get-Value $p 'DriverInfPath'; driverVersion = Get-Value $p 'DriverVersion'; driverMaker = Get-Value $p 'DriverProvider'
        reported = Get-Value $p 'BusReportedDeviceDesc'; parent = Get-Value $p 'Parent'; location = Get-Value $p 'LocationInfo'
        first = Get-Stamp (Get-Value $p 'FirstInstallDate'); arrived = Get-Stamp (Get-Value $p 'LastArrivalDate'); removed = Get-Stamp (Get-Value $p 'LastRemovalDate')
      }
    })
}

# Windows writes no line for an ordinary arrival, but one for the first installation, for faults and for removals.
function Get-History {
  $since = (Get-Date).AddDays(-$Days)
  @(foreach ($log in 'Microsoft-Windows-Kernel-PnP/Configuration', 'Microsoft-Windows-Kernel-PnP/Device Management') {
      Get-WinEvent -FilterHashtable @{ LogName = $log; StartTime = $since } -ErrorAction SilentlyContinue | Where-Object { $_.Message -match 'Device USB\\' } | ForEach-Object {
        [ordered]@{ at = $_.TimeCreated.ToString('yyyy-MM-ddTHH:mm:ss'); id = $_.Id; level = $_.Level; text = ($_.Message -replace '\s+', ' ') }
      }
    }) | Sort-Object { $_.at }
}

# Sleep and wake, start and stop: they also end a connection.
function Get-Power {
  $since = (Get-Date).AddDays(-$Days)
  @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 42, 107, 109, 506, 507; StartTime = $since } -ErrorAction SilentlyContinue | ForEach-Object {
      [ordered]@{ at = $_.TimeCreated.ToString('yyyy-MM-ddTHH:mm:ss'); asleep = $_.Id -in 42, 109, 506 }
    }) | Sort-Object { $_.at }
}

$snapshot = [ordered]@{
  kind = 'snapshot'; at = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ss')
  windows = (Get-CimInstance Win32_OperatingSystem).Version
  started = (Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('yyyy-MM-ddTHH:mm:ss')
  ports = @([IO.Ports.SerialPort]::GetPortNames() | Sort-Object -Unique)
  sockets = Get-Sockets
  devices = Get-Devices
  history = @(Get-History)
  power = @(Get-Power)
  installationBlocked = [bool](Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\DeviceInstall\Restrictions' -ErrorAction SilentlyContinue)
}
[Console]::Out.WriteLine(($snapshot | ConvertTo-Json -Depth 6 -Compress))
if (-not $Watch) { exit 0 }

$key = { param($s) "$($s.hub)|$($s.port)" }
$before = @{}; foreach ($s in Get-Sockets) { $before[(& $key $s)] = $s }
$portsBefore = $snapshot.ports
while (-not $Parent -or (Get-Process -Id $Parent -ErrorAction SilentlyContinue)) {
  Start-Sleep -Milliseconds 300
  $changed = @()
  foreach ($s in Get-Sockets) {
    $old = $before[(& $key $s)]
    if (-not $old -or $old.code -ne $s.code -or $old.usb -ne $s.usb) { $changed += $s; $before[(& $key $s)] = $s }
  }
  $ports = @([IO.Ports.SerialPort]::GetPortNames() | Sort-Object -Unique)
  if ($changed.Count -or ($ports -join ',') -ne ($portsBefore -join ',')) {
    $portsBefore = $ports
    [Console]::Out.WriteLine(([ordered]@{ kind = 'change'; at = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ss.fff'); sockets = $changed; ports = $ports } | ConvertTo-Json -Depth 5 -Compress))
  }
}
