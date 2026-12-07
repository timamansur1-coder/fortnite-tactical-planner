// MapSpawns: извлечение спавнеров карты Fortnite из локальных .utoc/.pak (CUE4Parse).
// Запускается из scripts/sync-game.ts. Режимы:
//   maps    — список карт World Partition (папки с _Generated_) и число ячеек;
//   stats   — частота классов акторов в ячейках карты (+ её EDL), чтобы подобрать правила классов;
//   extract — акторы, чей класс подходит под --classes, с мировыми координатами → JSON (--out).
// Мировая позиция = RelativeLocation корневого компонента, собранная по цепочке AttachParent (поворот и масштаб учитываются).
using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;
using CUE4Parse.Compression;
using CUE4Parse.Encryption.Aes;
using CUE4Parse.FileProvider;
using CUE4Parse.MappingsProvider.Usmap;
using CUE4Parse.UE4.Assets.Exports;
using CUE4Parse.UE4.Objects.Core.Math;
using CUE4Parse.UE4.Objects.Core.Misc;
using CUE4Parse.UE4.Objects.UObject;
using CUE4Parse.UE4.Versions;

var opt = ParseArgs(args);
string Need(string k) => opt.TryGetValue(k, out var v) ? v : throw new ArgumentException($"нужен --{k}");
var mode = Need("mode");

var oodlePath = Need("oodle");
// Oodle (распаковка паков Fortnite) в игре встроен в exe; если DLL нет — CUE4Parse скачивает её с OodleUE (GitHub)
if (!File.Exists(oodlePath)) { Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(oodlePath))!); if (!OodleHelper.DownloadOodleDll(ref oodlePath)) throw new Exception("не удалось скачать Oodle"); }
OodleHelper.Initialize(oodlePath);
var provider = new DefaultFileProvider(Need("paks"), SearchOption.TopDirectoryOnly, new VersionContainer(EGame.GAME_UE6_0), StringComparer.OrdinalIgnoreCase);
provider.MappingsContainer = new FileUsmapTypeMappingsProvider(Need("usmap"), StringComparer.OrdinalIgnoreCase);
provider.Initialize();
var aes = JsonDocument.Parse(File.ReadAllText(Need("aes"))).RootElement.GetProperty("data");
var keys = new List<KeyValuePair<FGuid, FAesKey>> { new(new FGuid(), new FAesKey("0x" + aes.GetProperty("mainKey").GetString())) };
foreach (var k in aes.GetProperty("dynamicKeys").EnumerateArray())
    keys.Add(new(new FGuid(k.GetProperty("pakGuid").GetString()!), new FAesKey("0x" + k.GetProperty("key").GetString())));
// CUE4Parse монтирует контейнеры параллельно и молча пропускает упавшие — повторяем, пока что-то добавляется
var mounted = provider.SubmitKeys(keys);
for (var retry = 0; retry < 5; retry++)
{
    var more = provider.SubmitKeys(keys);
    if (more == 0) break;
    mounted += more;
}
var keyGuids = keys.Select(k => k.Key).ToHashSet();
var missed = provider.UnloadedVfs.Where(r => r.HasDirectoryIndex && keyGuids.Contains(r.EncryptionKeyGuid)).Select(r => r.Name).ToList();
if (missed.Count > 0) Console.Error.WriteLine($"WARNING: не смонтированы ({missed.Count}): {string.Join(", ", missed)}");
provider.PostMount();
Console.Error.WriteLine($"mounted {mounted} containers, {provider.Files.Count} files, build {aes.GetProperty("build").GetString()}");

if (mode == "maps")
{
    var maps = provider.Files.Keys
        .Where(p => p.Contains("/_Generated_/", StringComparison.OrdinalIgnoreCase) && !p.Contains("/EDL/", StringComparison.OrdinalIgnoreCase))
        .GroupBy(p => p[..p.IndexOf("/_Generated_/", StringComparison.OrdinalIgnoreCase)])
        .Select(g => new { root = g.Key, cells = g.Count(p => p.EndsWith(".umap")) })
        .Where(m => m.cells >= int.Parse(opt.GetValueOrDefault("min-cells", "300")))
        .OrderByDescending(m => m.cells);
    Console.WriteLine(JsonSerializer.Serialize(maps));
    return;
}

var root = Need("root").TrimEnd('/');
// EDL (External Data Layer) другой фичи: .../Content/EDL/<hash>/<Plugin>/<путь карты>/_Generated_/
var contentAt = root.IndexOf("/Content/", StringComparison.OrdinalIgnoreCase);
var plugin = root[..contentAt].Split('/').Last();
var edlSuffix = $"/{plugin}/{root[(contentAt + "/Content/".Length)..]}/_Generated_/";
var cells = provider.Files.Keys.Where(p => p.EndsWith(".umap", StringComparison.OrdinalIgnoreCase) && (
        p.StartsWith(root + "/_Generated_/", StringComparison.OrdinalIgnoreCase) ||
        (p.Contains("/EDL/", StringComparison.OrdinalIgnoreCase) && p.Contains(edlSuffix, StringComparison.OrdinalIgnoreCase))))
    .OrderBy(p => p, StringComparer.Ordinal).ToList();
Console.Error.WriteLine($"{root}: {cells.Count} cells (with EDL)");

var classes = new Regex(opt.GetValueOrDefault("classes", "."), RegexOptions.IgnoreCase);
var counts = new Dictionary<string, int>();
var records = new List<Dictionary<string, object>>();
var seen = new HashSet<string>();
int fails = 0, noRoot = 0;
var sw = Stopwatch.StartNew();
foreach (var cell in cells)
{
    IEnumerable<UObject> exports;
    try { exports = provider.LoadPackage(cell).GetExports(); }
    catch (Exception ex) { if (fails++ < 3) Console.Error.WriteLine($"fail {cell}: {ex.Message}"); continue; }
    foreach (var e in exports)
    {
        var cls = e.ExportType;
        if (mode == "stats") { counts[cls] = counts.GetValueOrDefault(cls) + 1; continue; }
        if (!classes.IsMatch(cls) || !e.TryGetValue(out FPackageIndex rootIdx, "RootComponent")) continue;
        var comp = rootIdx.Load<UObject>();
        if (comp == null) { noRoot++; continue; }
        var w = WorldLocation(comp);
        // один и тот же актор может попасть в несколько ячеек (HLOD/EDL) — берём один раз
        if (!seen.Add(cell + "|" + e.Name) || !seen.Add($"{cls}|{w.X:F0}|{w.Y:F0}|{w.Z:F0}")) continue;
        records.Add(new() { ["Type"] = cls, ["ClassPath"] = e.Class?.GetPathName() ?? "", ["Name"] = e.Name, ["Package"] = cell, ["Translation"] = new Dictionary<string, double> { ["X"] = Math.Round(w.X, 1), ["Y"] = Math.Round(w.Y, 1), ["Z"] = Math.Round(w.Z, 1) } });
    }
}
Console.Error.WriteLine($"done in {sw.Elapsed.TotalSeconds:F0}s, fails {fails}, actors without root {noRoot}");

if (mode == "stats")
{
    foreach (var kv in counts.Where(kv => classes.IsMatch(kv.Key)).OrderByDescending(kv => kv.Value))
        Console.WriteLine($"{kv.Value,8}  {kv.Key}");
    return;
}
var outPath = Need("out");
var tmp = outPath + ".tmp";
File.WriteAllText(tmp, JsonSerializer.Serialize(new Dictionary<string, object>
{
    ["build"] = aes.GetProperty("build").GetString() ?? "",
    ["root"] = root,
    ["cells"] = cells.Count,
    ["actors"] = records,
}));
File.Move(tmp, outPath, true);
Console.Error.WriteLine($"{records.Count} actors -> {outPath}");

// Цепочка AttachParent: world = parentWorld * (S, R, T) компонента.
static FVector WorldLocation(UObject comp)
{
    var loc = FVector.ZeroVector;
    var depth = 0;
    for (var c = comp; c != null && depth++ < 32;)
    {
        var t = c.GetOrDefault("RelativeLocation", FVector.ZeroVector);
        var r = c.GetOrDefault("RelativeRotation", new FRotator(0, 0, 0));
        var s = c.GetOrDefault("RelativeScale3D", FVector.OneVector);
        loc = r.Quaternion().RotateVector(new FVector(loc.X * s.X, loc.Y * s.Y, loc.Z * s.Z)) + t;
        c = c.TryGetValue(out FPackageIndex parent, "AttachParent") ? parent.Load<UObject>() : null;
    }
    return loc;
}

static Dictionary<string, string> ParseArgs(string[] a)
{
    var d = new Dictionary<string, string>();
    for (var i = 0; i + 1 < a.Length; i += 2) d[a[i].TrimStart('-')] = a[i + 1];
    return d;
}
