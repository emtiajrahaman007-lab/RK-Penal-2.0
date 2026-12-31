/**
 * RK Aim Lab — Unity export
 * Generates a customized AutoAimController.cs and a real .unitypackage
 * (gzipped tar with Unity GUID / asset.meta / pathname entries) entirely in the browser.
 */

export const DEMO_SETUP_CS = `#if UNITY_EDITOR
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using YourGame.Combat;

namespace RK.AimLab.Editor
{
    /// <summary>
    /// One-click demo scene for AutoAimController.
    /// Menu: RK Aim Lab -> Create Demo Scene
    /// </summary>
    public static class AutoAimDemoSetup
    {
        private const string Root = "Assets/RK Aim Lab";

        [MenuItem("RK Aim Lab/Create Demo Scene")]
        public static void CreateDemoScene()
        {
            if (!Directory.Exists(Root)) Directory.CreateDirectory(Root);

            int enemyLayer = EnsureLayer("RK Enemy");
            int obstacleLayer = EnsureLayer("RK Obstacle");
            if (enemyLayer < 0 || obstacleLayer < 0)
            {
                Debug.LogError("[RK Aim Lab] No free user layers (8-31). Free two layers and retry.");
                return;
            }

            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            // Ground
            GameObject ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "Ground";
            ground.transform.localScale = new Vector3(20f, 1f, 20f);
            Renderer groundRenderer = ground.GetComponent<Renderer>();
            Material groundMat = new Material(Shader.Find("Standard"));
            groundMat.color = new Color(0.08f, 0.12f, 0.18f);
            groundRenderer.sharedMaterial = groundMat;

            // Player rig: AutoAimController + DemoWeapon on the same transform
            GameObject player = new GameObject("Player Rig");
            player.transform.position = new Vector3(0f, 0f, -14f);
            player.AddComponent<CapsuleCollider>();
            AutoAimController controller = player.AddComponent<AutoAimController>();
            player.AddComponent<DemoWeapon>();
            DemoWeapon weapon = player.GetComponent<DemoWeapon>();

            SerializedObject so = new SerializedObject(controller);
            so.FindProperty("enemyLayer").intValue = 1 << enemyLayer;
            so.FindProperty("obstacleLayer").intValue = 1 << obstacleLayer;
            // Wire UnityEvents from the Inspector-configured script to the sample weapon
            UnityEditor.Events.UnityEventTools.AddPersistentListener(controller.onFireDown, weapon.SetFiring, true);
            UnityEditor.Events.UnityEventTools.AddPersistentListener(controller.onFireUp, weapon.SetFiring, false);
            so.ApplyModifiedPropertiesWithoutUndo();

            // Targets (RK Enemy layer)
            Vector3[] enemyPositions = new Vector3[]
            {
                new Vector3(-10f, 0f, 10f), new Vector3(-3f, 0f, 20f),
                new Vector3(5f, 0f, 14f),   new Vector3(12f, 0f, 26f),
                new Vector3(-16f, 0f, 28f), new Vector3(0f, 0f, 34f),
                new Vector3(9f, 0f, 38f),   new Vector3(-7f, 0f, 42f)
            };
            for (int i = 0; i < enemyPositions.Length; i++)
            {
                GameObject enemy = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                enemy.name = "Enemy " + (i + 1).ToString("00");
                enemy.transform.position = enemyPositions[i];
                enemy.layer = enemyLayer;
                Renderer r = enemy.GetComponent<Renderer>();
                Material m = new Material(Shader.Find("Standard"));
                m.color = new Color(0.95f, 0.25f, 0.35f);
                r.sharedMaterial = m;
            }

            // Cover (RK Obstacle layer only — never put enemies on this layer)
            Vector3[] coverPos = new Vector3[]
            {
                new Vector3(-15f, 1.5f, 8f),  new Vector3(15f, 1.5f, 14f),
                new Vector3(0f, 1.5f, 26f),   new Vector3(-22f, 1.5f, 32f)
            };
            Vector3[] coverScale = new Vector3[]
            {
                new Vector3(2f, 3f, 9f), new Vector3(2f, 3f, 9f),
                new Vector3(10f, 3f, 2f), new Vector3(8f, 3f, 2f)
            };
            for (int i = 0; i < coverPos.Length; i++)
            {
                GameObject wall = GameObject.CreatePrimitive(PrimitiveType.Cube);
                wall.name = "Cover " + (i + 1).ToString("00");
                wall.transform.position = coverPos[i];
                wall.transform.localScale = coverScale[i];
                wall.layer = obstacleLayer;
                Renderer r = wall.GetComponent<Renderer>();
                Material m = new Material(Shader.Find("Standard"));
                m.color = new Color(0.35f, 0.45f, 0.60f);
                r.sharedMaterial = m;
            }

            // Camera + light
            GameObject camGo = new GameObject("Demo Camera");
            camGo.transform.position = new Vector3(0f, 18f, -30f);
            camGo.transform.LookAt(new Vector3(0f, 1f, 14f));
            Camera cam = camGo.AddComponent<Camera>();
            cam.fieldOfView = 55f;
            camGo.AddComponent<AudioListener>();

            GameObject lightGo = new GameObject("Directional Light");
            lightGo.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
            Light light = lightGo.AddComponent<Light>();
            light.type = LightType.Directional;
            light.intensity = 1.1f;

            string scenePath = Root + "/Demo.unity";
            EditorSceneManager.SaveScene(EditorSceneManager.GetActiveScene(), scenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(scenePath, true) };
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[RK Aim Lab] Demo scene created at " + scenePath + ". Press Play to test auto-aim.");
        }

        private static int EnsureLayer(string layerName)
        {
            SerializedObject tagManager = new SerializedObject(
                AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/TagManager.asset")[0]);
            SerializedProperty layers = tagManager.FindProperty("layers");
            for (int i = 8; i < 32; i++)
            {
                SerializedProperty sp = layers.GetArrayElementAtIndex(i);
                if (sp.stringValue == layerName) return i;
            }
            for (int i = 8; i < 32; i++)
            {
                SerializedProperty sp = layers.GetArrayElementAtIndex(i);
                if (string.IsNullOrEmpty(sp.stringValue))
                {
                    sp.stringValue = layerName;
                    tagManager.ApplyModifiedProperties();
                    AssetDatabase.SaveAssets();
                    return i;
                }
            }
            return -1;
        }
    }
}
#endif
`;

export const DEMO_WEAPON_CS = `using UnityEngine;
using UnityEngine.Events;
using YourGame.Combat;

namespace RK.AimLab
{
    /// <summary>
    /// Sample weapon showing how to wire AutoAimController's fire events
    /// to your own shooting logic. Replace with your real weapon script.
    /// </summary>
    [RequireComponent(typeof(AutoAimController))]
    public class DemoWeapon : MonoBehaviour
    {
        [SerializeField] private float range = 60f;
        [SerializeField] private float fireInterval = 0.12f;
        private bool _firing;
        private float _cooldown;

        private void Start()
        {
            AutoAimController aim = GetComponent<AutoAimController>();
            aim.onFireDown.AddListener(() => SetFiring(true));
            aim.onFireUp.AddListener(() => SetFiring(false));
            aim.onTargetChanged.AddListener(OnTargetChanged);
        }

        private void Update()
        {
            _cooldown -= Time.deltaTime;
            if (!_firing || _cooldown > 0f) return;
            _cooldown = fireInterval;
            Shoot();
        }

        private void Shoot()
        {
            Vector3 origin = transform.position + Vector3.up * 1.6f;
            Vector3 dir = transform.forward;
            if (Physics.Raycast(origin, dir, out RaycastHit hit, range))
            {
                Debug.DrawLine(origin, hit.point, Color.red, 0.15f);
                Debug.Log("[RK Aim Lab] Hit " + hit.collider.name + " at " + hit.distance.ToString("F1") + "m");
            }
            else
            {
                Debug.DrawRay(origin, dir * range, Color.green, 0.15f);
            }
        }

        private void OnTargetChanged(Transform target)
        {
            Debug.Log("[RK Aim Lab] Target: " + (target == null ? "none" : target.name));
        }

        public void SetFiring(bool value)
        {
            _firing = value;
        }
    }
}
`;

const PACKAGE_README = `# RK Aim Lab — Unity Package

Generated from your \`AutoAimController.cs\` with the tuned defaults from RK Aim Lab.

## Quick start
1. In Unity: **Assets → Import Package → Custom Package…** → select this \`.unitypackage\`.
2. Menu: **RK Aim Lab → Create Demo Scene** (creates layers, player, cover, targets, camera and a wired sample weapon).
3. Press **Play**.

## Using the script in your own game
1. Attach \`AutoAimController\` to your player or camera rig.
2. Set \`enemyLayer\` to the layer your enemies' colliders use.
3. Set \`obstacleLayer\` to walls/cover **only** — never include the enemy layer, or line-of-sight checks will always fail.
4. Wire \`onFireDown\` / \`onFireUp\` to your weapon's fire start/stop methods, or use \`DemoWeapon\` as a template.
5. For soft assist (\`lockOn = false\`), call \`ApplySoftAssist(rawLookDirection)\` from your look/input code and use the returned direction.

## Fields
| Field | Meaning |
| --- | --- |
| maxRange | Acquisition radius in meters |
| maxAngleDegrees | Half-angle of the aim cone |
| requireLineOfSight | Raycast against obstacleLayer before locking |
| autoAimEnabled | Master toggle (SetEnabled) |
| lockOn | true = rotate pivot to target; false = soft assist via ApplySoftAssist |
| assistStrength | 0..1 pull strength for soft assist |
| turnSpeedDegrees | Max tracking speed in degrees/second |
| retargetInterval | Seconds between target re-acquisition |
| autoFire | Fire when inside fireAngleTolerance |
| fireAngleTolerance | Degrees of allowed aim error for auto-fire |

Uses UnityEngine physics against colliders in your own scene only.
`;

const FIELD_DEFAULTS = {
  enemyLayer: (s) => `1 << ${Math.max(0, Math.min(31, Math.round(Math.log2(Math.max(1, s.enemyLayer)))))}`,
  obstacleLayer: (s) => `1 << ${Math.max(0, Math.min(31, Math.round(Math.log2(Math.max(1, s.obstacleLayer)))))}`,
  maxRange: (s) => `${Number(s.maxRange).toFixed(1).replace(/\.0$/, '')}f`,
  maxAngleDegrees: (s) => `${Number(s.maxAngleDegrees).toFixed(1).replace(/\.0$/, '')}f`,
  requireLineOfSight: (s) => (s.requireLineOfSight ? 'true' : 'false'),
  autoAimEnabled: (s) => (s.autoAimEnabled ? 'true' : 'false'),
  lockOn: (s) => (s.lockOn ? 'true' : 'false'),
  assistStrength: (s) => `${Number(s.assistStrength).toFixed(2).replace(/0$/, '')}f`,
  turnSpeedDegrees: (s) => `${Number(s.turnSpeedDegrees).toFixed(1).replace(/\.0$/, '')}f`,
  retargetInterval: (s) => `${Number(s.retargetInterval).toFixed(2).replace(/0$/, '')}f`,
  autoFire: (s) => (s.autoFire ? 'true' : 'false'),
  fireAngleTolerance: (s) => `${Number(s.fireAngleTolerance).toFixed(1).replace(/\.0$/, '')}f`,
};

/** Patch only the [SerializeField] default values in the exact original C# source. */
export function generateControllerSource(settings, originalSource) {
  let src = originalSource;
  for (const [field, fmt] of Object.entries(FIELD_DEFAULTS)) {
    const value = fmt(settings);
    const re = new RegExp(`(private (?:LayerMask|float|bool) ${field}\\s*=\\s*)([^;]+)(;)`);
    const withDefault = new RegExp(`(private (?:LayerMask|float|bool) ${field})(\\s*;)`);
    if (re.test(src)) {
      src = src.replace(re, `$1${value}$3`);
    } else if (withDefault.test(src)) {
      src = src.replace(withDefault, `$1 = ${value};`);
    }
  }
  return src;
}

export function generatePackageReadme(settings) {
  return PACKAGE_README.replace(
    'Generated from your `AutoAimController.cs` with the tuned defaults from RK Aim Lab.',
    `Generated from your \`AutoAimController.cs\` with the tuned defaults from RK Aim Lab (maxRange ${settings.maxRange}m, cone ${settings.maxAngleDegrees}°, ${settings.lockOn ? 'lock-on' : 'soft assist'}, auto-fire ${settings.autoFire ? 'on' : 'off'}).`
  );
}

function monoMeta(guid) {
  return `fileFormatVersion: 2
guid: ${guid}
MonoImporter:
  externalObjects: {}
  serializedVersion: 2
  defaultReferences: []
  executionOrder: 0
  icon: {instanceID: 0}
  userData:
  assetBundleName:
  assetBundleVariant:
`;
}

function defaultMeta(guid, folder = false) {
  return `fileFormatVersion: 2
guid: ${guid}
folderAsset: ${folder ? 'yes' : 'no'}
DefaultImporter:
  externalObjects: {}
  userData:
  assetBundleName:
  assetBundleVariant:
`;
}

function randomGuid() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const utf8 = (s) => new TextEncoder().encode(s);
const concatBytes = (parts) => {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
};

function tarHeader(name, size) {
  const h = new Uint8Array(512);
  const write = (str, off, len) => {
    for (let i = 0; i < len; i++) h[off + i] = i < str.length ? str.charCodeAt(i) : 0;
  };
  write(name, 0, 100);
  write('0000644', 100, 7); h[107] = 0;
  write('0000000', 108, 7); h[115] = 0;
  write('0000000', 116, 7); h[123] = 0;
  write(size.toString(8).padStart(11, '0'), 124, 11); h[135] = 0;
  write('00000000000', 136, 11); h[147] = 0;
  for (let i = 148; i < 156; i++) h[i] = 32; // checksum placeholder
  h[156] = 48; // '0' regular file
  write('ustar', 257, 5); h[262] = 0;
  write('00', 263, 2);
  write('0000000', 329, 7); h[336] = 0;
  write('0000000', 337, 7); h[344] = 0;
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += h[i];
  write(sum.toString(8).padStart(6, '0'), 148, 6); h[154] = 0; h[155] = 32;
  return h;
}

function tarEntry(name, data) {
  const padded = Math.ceil(data.length / 512) * 512;
  const block = new Uint8Array(512 + padded);
  block.set(tarHeader(name, data.length), 0);
  block.set(data, 512);
  return block;
}

/** Build a valid Unity .unitypackage (gzipped tar) as Uint8Array. */
export async function generateUnityPackage(settings, originalSource) {
  const entries = [];
  const addAsset = (pathname, content, isScript = false) => {
    const guid = randomGuid();
    const bytes = utf8(content);
    entries.push(tarEntry(`${guid}/pathname`, utf8(pathname + '\n')));
    entries.push(tarEntry(`${guid}/asset`, bytes));
    entries.push(tarEntry(`${guid}/asset.meta`, utf8(isScript ? monoMeta(guid) : defaultMeta(guid))));
  };

  const folderGuid = randomGuid();
  entries.push(tarEntry(`${folderGuid}/pathname`, utf8('Assets/RK Aim Lab\n')));
  entries.push(tarEntry(`${folderGuid}/asset.meta`, utf8(defaultMeta(folderGuid, true))));

  addAsset('Assets/RK Aim Lab/AutoAimController.cs', generateControllerSource(settings, originalSource), true);
  addAsset('Assets/RK Aim Lab/AutoAimDemoSetup.cs', DEMO_SETUP_CS, true);
  addAsset('Assets/RK Aim Lab/DemoWeapon.cs', DEMO_WEAPON_CS, true);
  addAsset('Assets/RK Aim Lab/README.md', generatePackageReadme(settings), false);

  const tar = concatBytes([...entries, new Uint8Array(1024)]);
  if (typeof CompressionStream === 'undefined') {
    throw new Error('Gzip compression is not supported in this browser. Please download AutoAimController.cs instead.');
  }
  const stream = new Blob([tar]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
