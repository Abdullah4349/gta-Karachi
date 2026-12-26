using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using Karachi.Core;
using UnityEditor;
using UnityEngine;
using Unity.Scripting.LifecycleManagement;

namespace Karachi.Editor
{
    /// <summary>
    /// Safely repairs broken m_Script references (fileID: 0) on existing Karachi ScriptableObject assets
    /// in-place without deleting, recreating, or discarding any serialized data.
    /// </summary>
    [NoAutoStaticsCleanup]
    public static class KarachiScriptableObjectRepair
    {
        private const string SoRoot = "Assets/Karachi/ScriptableObjects";
        private static readonly UTF8Encoding Utf8NoBom = new UTF8Encoding(false);

        private static readonly Regex ScriptLineRegex = new Regex(
            @"^([ \t]*m_Script:[ \t]*)\{[^}]*\}",
            RegexOptions.Multiline | RegexOptions.Compiled);

        private static readonly Regex EditorClassIdRegex = new Regex(
            @"^[ \t]*m_EditorClassIdentifier:[ \t]*([^\r\n]*)",
            RegexOptions.Multiline | RegexOptions.Compiled);

        private sealed class RepairTarget
        {
            public string AssetPath;
            public string ExpectedTypeName;
        }

        [MenuItem("Tools/Karachi/4. Repair Missing ScriptableObject References")]
        public static void RepairMissingReferences()
        {
            var guidMap = ResolveScriptGuids();
            if (guidMap.Count < 3)
            {
                Debug.LogError("[KarachiRepair] Could not resolve all 3 ScriptableObject script GUIDs. Ensure DistrictConfigSO.cs, MissionSO.cs, and CityDatabaseSO.cs exist and compiled cleanly.");
                return;
            }

            var targets = CollectTargetAssets();
            if (targets.Count == 0)
            {
                Debug.LogWarning($"[KarachiRepair] No target assets found under {SoRoot}.");
                return;
            }

            string backupDir = Path.Combine(Directory.GetParent(Application.dataPath)?.FullName ?? Application.dataPath, "Temp", "KarachiSoRepairBackups");
            int repairedCount = 0;
            int alreadyValidCount = 0;
            int skippedCount = 0;

            foreach (var target in targets)
            {
                string fullPath = ToFullPath(target.AssetPath);
                if (!File.Exists(fullPath))
                {
                    skippedCount++;
                    continue;
                }

                string raw = File.ReadAllText(fullPath, Utf8NoBom);
                if (!raw.StartsWith("%YAML", StringComparison.Ordinal))
                {
                    Debug.LogWarning($"[KarachiRepair] Skipping non-YAML (binary) asset: {target.AssetPath}");
                    skippedCount++;
                    continue;
                }

                string detectedType = DetectTypeName(raw, target.ExpectedTypeName);
                if (!guidMap.TryGetValue(detectedType, out string targetGuid) || string.IsNullOrEmpty(targetGuid))
                {
                    Debug.LogWarning($"[KarachiRepair] Unknown script type '{detectedType}' for {target.AssetPath}");
                    skippedCount++;
                    continue;
                }

                string expectedScriptValue = $"{{fileID: 11500000, guid: {targetGuid}, type: 3}}";
                var match = ScriptLineRegex.Match(raw);
                if (!match.Success)
                {
                    Debug.LogWarning($"[KarachiRepair] No m_Script line found in {target.AssetPath}");
                    skippedCount++;
                    continue;
                }

                string existingLine = match.Value;
                if (existingLine.Contains($"guid: {targetGuid}", StringComparison.OrdinalIgnoreCase) &&
                    existingLine.Contains("fileID: 11500000", StringComparison.Ordinal))
                {
                    alreadyValidCount++;
                    continue;
                }

                // Only repair broken references (fileID: 0) or stale CityScriptableObjects GUID on non-District assets.
                bool isBroken = existingLine.Contains("fileID: 0", StringComparison.Ordinal);
                bool isStaleSharedGuid = detectedType != nameof(DistrictConfigSO) &&
                                         existingLine.Contains("53ce3e583572148448e26d7904915240", StringComparison.OrdinalIgnoreCase);

                if (!isBroken && !isStaleSharedGuid)
                {
                    Debug.Log($"[KarachiRepair] Leaving custom m_Script intact in {target.AssetPath}: {existingLine.Trim()}");
                    alreadyValidCount++;
                    continue;
                }

                Directory.CreateDirectory(backupDir);
                string backupPath = Path.Combine(backupDir, Path.GetFileName(fullPath) + ".bak");
                File.Copy(fullPath, backupPath, true);

                string updated = ScriptLineRegex.Replace(raw, $"$1{expectedScriptValue}", 1);

                // Ensure m_EditorClassIdentifier is present and accurate only when missing/blank.
                var idMatch = EditorClassIdRegex.Match(updated);
                if (idMatch.Success && string.IsNullOrWhiteSpace(idMatch.Groups[1].Value))
                {
                    string nl = updated.Contains("\r\n") ? "\r\n" : "\n";
                    updated = EditorClassIdRegex.Replace(
                        updated,
                        $"  m_EditorClassIdentifier: Karachi.Core:Karachi.Core:{detectedType}",
                        1);
                    if (!updated.EndsWith(nl, StringComparison.Ordinal)) updated += nl;
                }

                string tmpPath = fullPath + ".repair.tmp";
                File.WriteAllText(tmpPath, updated, Utf8NoBom);
                File.Copy(tmpPath, fullPath, true);
                File.Delete(tmpPath);

                repairedCount++;
                Debug.Log($"[KarachiRepair] Repaired {target.AssetPath} -> {detectedType} (guid: {targetGuid}) | backup: {backupPath}");
            }

            if (repairedCount > 0)
            {
                AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            }

            Debug.Log($"[KarachiRepair] Done. Repaired: {repairedCount}, Already valid: {alreadyValidCount}, Skipped: {skippedCount}.");
            VerifyScriptableObjectReferences();
        }

        [MenuItem("Tools/Karachi/5. Verify ScriptableObject References")]
        public static void VerifyScriptableObjectReferences()
        {
            var guidMap = ResolveScriptGuids();
            var targets = CollectTargetAssets();
            int ok = 0;
            int broken = 0;

            foreach (var target in targets)
            {
                UnityEngine.Object asset = target.ExpectedTypeName switch
                {
                    nameof(CityDatabaseSO) => AssetDatabase.LoadAssetAtPath<CityDatabaseSO>(target.AssetPath),
                    nameof(MissionSO) => AssetDatabase.LoadAssetAtPath<MissionSO>(target.AssetPath),
                    nameof(DistrictConfigSO) => AssetDatabase.LoadAssetAtPath<DistrictConfigSO>(target.AssetPath),
                    _ => AssetDatabase.LoadMainAssetAtPath(target.AssetPath)
                };

                if (asset == null)
                {
                    broken++;
                    Debug.LogError($"[KarachiVerify] FAILED to load {target.AssetPath} as {target.ExpectedTypeName}");
                    continue;
                }

                ok++;
                if (asset is CityDatabaseSO db)
                {
                    Debug.Log(
                        $"[KarachiVerify] OK {target.AssetPath} | " +
                        $"districts={db.districts?.Count ?? 0}, missions={db.missions?.Count ?? 0}, " +
                        $"neighborhoods={db.neighborhoods?.Length ?? 0}, npcs={db.npcContacts?.Length ?? 0}, " +
                        $"pickups={db.cashPickups?.Length ?? 0}, landmarks={db.landmarks?.Length ?? 0}, " +
                        $"stunts={db.stuntJumps?.Length ?? 0}, traps={db.speedTraps?.Length ?? 0}, " +
                        $"hospitals={db.hospitalRespawns?.Length ?? 0}, thanas={db.thanaRespawns?.Length ?? 0}");
                }
                else if (asset is MissionSO m)
                {
                    Debug.Log($"[KarachiVerify] OK {target.AssetPath} | id={m.id}, reward={m.reward}, checkpoints={m.checkpoints?.Length ?? 0}");
                }
                else if (asset is DistrictConfigSO d)
                {
                    Debug.Log($"[KarachiVerify] OK {target.AssetPath} | id={d.id}, name={d.displayName}");
                }
            }

            string guidSummary = $"DistrictConfigSO={LookupGuid(guidMap, nameof(DistrictConfigSO))}, " +
                                 $"MissionSO={LookupGuid(guidMap, nameof(MissionSO))}, " +
                                 $"CityDatabaseSO={LookupGuid(guidMap, nameof(CityDatabaseSO))}";
            Debug.Log($"[KarachiVerify] Summary: {ok} valid, {broken} failed. Script GUIDs: {guidSummary}");
        }

        private static string LookupGuid(Dictionary<string, string> map, string key)
        {
            return map.TryGetValue(key, out string value) ? value : "MISSING";
        }

        private static Dictionary<string, string> ResolveScriptGuids()
        {
            var map = new Dictionary<string, string>();
            string[] names = { nameof(DistrictConfigSO), nameof(MissionSO), nameof(CityDatabaseSO) };

            foreach (string typeName in names)
            {
                string expectedPath = $"Assets/Karachi/Scripts/Core/{typeName}.cs";
                string guid = AssetDatabase.AssetPathToGUID(expectedPath);
                if (string.IsNullOrEmpty(guid))
                {
                    string[] found = AssetDatabase.FindAssets($"{typeName} t:MonoScript");
                    foreach (string g in found)
                    {
                        string p = AssetDatabase.GUIDToAssetPath(g);
                        if (string.Equals(Path.GetFileNameWithoutExtension(p), typeName, StringComparison.Ordinal))
                        {
                            guid = g;
                            break;
                        }
                    }
                }
                if (!string.IsNullOrEmpty(guid))
                {
                    map[typeName] = guid;
                }
            }
            return map;
        }

        private static List<RepairTarget> CollectTargetAssets()
        {
            var list = new List<RepairTarget>();

            string dbPath = $"{SoRoot}/KarachiCityDatabase.asset";
            if (File.Exists(ToFullPath(dbPath)))
            {
                list.Add(new RepairTarget { AssetPath = dbPath, ExpectedTypeName = nameof(CityDatabaseSO) });
            }

            AddFolderAssets(list, $"{SoRoot}/Missions", nameof(MissionSO));
            AddFolderAssets(list, $"{SoRoot}/Districts", nameof(DistrictConfigSO));
            return list;
        }

        private static void AddFolderAssets(List<RepairTarget> list, string assetFolder, string expectedType)
        {
            string fullDir = ToFullPath(assetFolder);
            if (!Directory.Exists(fullDir)) return;

            string[] files = Directory.GetFiles(fullDir, "*.asset", SearchOption.TopDirectoryOnly);
            Array.Sort(files, StringComparer.OrdinalIgnoreCase);
            foreach (string f in files)
            {
                list.Add(new RepairTarget
                {
                    AssetPath = $"{assetFolder}/{Path.GetFileName(f)}",
                    ExpectedTypeName = expectedType
                });
            }
        }

        private static string DetectTypeName(string yaml, string fallback)
        {
            var m = EditorClassIdRegex.Match(yaml);
            if (m.Success)
            {
                string val = m.Groups[1].Value.Trim();
                if (val.EndsWith(nameof(CityDatabaseSO), StringComparison.Ordinal)) return nameof(CityDatabaseSO);
                if (val.EndsWith(nameof(MissionSO), StringComparison.Ordinal)) return nameof(MissionSO);
                if (val.EndsWith(nameof(DistrictConfigSO), StringComparison.Ordinal)) return nameof(DistrictConfigSO);
            }
            return fallback;
        }

        private static string ToFullPath(string assetPath)
        {
            string projectRoot = Directory.GetParent(Application.dataPath)?.FullName ?? string.Empty;
            return Path.Combine(projectRoot, assetPath.Replace('/', Path.DirectorySeparatorChar));
        }
    }
}
