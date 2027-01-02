# Copies bytes between a Windows serial port and this program's standard input and output.
# Output: for every block read, 8 bytes time in ms (double), 4 bytes length, then the bytes as they came.
# Input: one command per line, sent to the port with a line feed. QUIT ends the program.
# It only reads and sends text commands. It never touches the firmware.
param([Parameter(Mandatory = $true)][string]$Port, [switch]$Signals)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Ports;
using System.Threading;
public static class NbBridge {
  public static int Run(string name, bool signals) {
    var output = Console.OpenStandardOutput();
    var clock = Stopwatch.StartNew();
    using (var port = new SerialPort(name, 230400, Parity.None, 8, StopBits.One)) {
      port.ReadBufferSize = 1 << 20;
      port.WriteTimeout = 3000;
      // DTR first: the other order would restart the chip.
      port.DtrEnable = signals;
      port.RtsEnable = signals;
      port.Open();
      var stop = false;
      var failure = "";
      var reader = new Thread(() => {
        var buffer = new byte[65536];
        try {
          while (!stop) {
            int n = port.BaseStream.Read(buffer, 0, buffer.Length);
            double ms = clock.Elapsed.TotalMilliseconds;
            if (n <= 0) continue;
            output.Write(BitConverter.GetBytes(ms), 0, 8);
            output.Write(BitConverter.GetBytes(n), 0, 4);
            output.Write(buffer, 0, n);
            output.Flush();
          }
        } catch (Exception e) { if (!stop) { failure = e.GetType().Name + ": " + e.Message; Console.Error.WriteLine(failure); Environment.Exit(3); } }
      });
      reader.IsBackground = true;
      reader.Start();
      Console.Error.WriteLine("OPEN " + name);
      string line;
      while ((line = Console.In.ReadLine()) != null && line != "QUIT") {
        var bytes = System.Text.Encoding.ASCII.GetBytes(line + "\n");
        port.Write(bytes, 0, bytes.Length);
        Console.Error.WriteLine("SENT " + line + " " + clock.Elapsed.TotalMilliseconds.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture));
      }
      stop = true;
    }
    return 0;
  }
}
'@
exit [NbBridge]::Run($Port, [bool]$Signals)
