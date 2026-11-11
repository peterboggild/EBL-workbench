// Speaks every segment of a tutorial script to its own WAV (48 kHz 16-bit mono).
//   tts.exe <script.json> <outDir>
// A compiled twin of tts.ps1, written 2026-10-06 when Windows PowerShell and cscript both hung
// on this machine (script hosts go through AMSI; a compiled exe does not).
// Build: C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /r:System.Speech.dll /r:System.Web.Extensions.dll /out:%LOCALAPPDATA%\ebw-tutorial\tts.exe tts.cs
using System;
using System.Collections.Generic;
using System.IO;
using System.Speech.AudioFormat;
using System.Speech.Synthesis;
using System.Web.Script.Serialization;

class Tts {
  static int Main(string[] a) {
    var spec = (Dictionary<string, object>)new JavaScriptSerializer().DeserializeObject(File.ReadAllText(a[0], System.Text.Encoding.UTF8));
    Directory.CreateDirectory(a[1]);
    using (var s = new SpeechSynthesizer()) {
      try { s.SelectVoice((string)spec["voice"]); } catch { }
      s.Rate = Convert.ToInt32(spec["rate"]);
      var fmt = new SpeechAudioFormatInfo(48000, AudioBitsPerSample.Sixteen, AudioChannel.Mono);
      foreach (var o in (object[])spec["segments"]) {
        var seg = (Dictionary<string, object>)o;
        s.SetOutputToWaveFile(Path.Combine(a[1], (string)seg["id"] + ".wav"), fmt);
        s.Speak((string)seg["text"]);
        s.SetOutputToNull();
      }
    }
    Console.WriteLine("ok");
    return 0;
  }
}
