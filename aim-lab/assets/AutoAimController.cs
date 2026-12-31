using UnityEngine;
using UnityEngine.Events;

namespace YourGame.Combat
{
    /// <summary>
    /// Auto-aim / aim-assist component for YOUR OWN Unity game.
    /// Drop it on your player or camera rig, assign the enemy layer, and wire
    /// the fire events to your own weapon script.
    ///
    /// Uses only UnityEngine physics against objects in your own scene.
    /// Does not read memory, inject into other processes, or automate other apps.
    /// </summary>
    [DisallowMultipleComponent]
    public class AutoAimController : MonoBehaviour
    {
        [Header("Target Detection")]
        [SerializeField] private LayerMask enemyLayer;
        [SerializeField] private float maxRange = 60f;
        [Range(1f, 89f), SerializeField] private float maxAngleDegrees = 35f;
        [SerializeField] private bool requireLineOfSight = true;
        [SerializeField] private LayerMask obstacleLayer;

        [Header("Aim Behaviour")]
        [SerializeField] private bool autoAimEnabled = true;
        [Tooltip("true = continuously track target; false = soft assist via ApplySoftAssist()")]
        [SerializeField] private bool lockOn = true;
        [Range(0f, 1f), SerializeField] private float assistStrength = 0.6f;
        [SerializeField] private float turnSpeedDegrees = 240f;
        [SerializeField] private float retargetInterval = 0.12f;

        [Header("References")]
        [Tooltip("Transform that gets rotated (camera or player torso). Defaults to this object.")]
        [SerializeField] private Transform aimPivot;
        [Tooltip("Direction reference for the aim cone. Defaults to aimPivot.")]
        [SerializeField] private Transform forwardReference;

        [Header("Hooks - wire to your own weapon")]
        [SerializeField] private bool autoFire = false;
        [SerializeField] private float fireAngleTolerance = 3f;
        [SerializeField] private UnityEvent onFireDown = new UnityEvent();
        [SerializeField] private UnityEvent onFireUp = new UnityEvent();
        [SerializeField] private UnityEvent<Transform> onTargetChanged = new UnityEvent<Transform>();

        public Transform CurrentTarget { get; private set; }

        private readonly Collider[] _buffer = new Collider[64];
        private float _retargetTimer;
        private bool _firing;

        private void Awake()
        {
            if (aimPivot == null) aimPivot = transform;
            if (forwardReference == null) forwardReference = aimPivot;
        }

        private void Update()
        {
            if (!autoAimEnabled)
            {
                SetTarget(null);
                SetFiring(false);
                return;
            }

            _retargetTimer -= Time.deltaTime;
            if (_retargetTimer <= 0f)
            {
                _retargetTimer = retargetInterval;
                SetTarget(AcquireBestTarget());
            }

            if (CurrentTarget == null)
            {
                SetFiring(false);
                return;
            }

            if (lockOn)
            {
                Vector3 aimDir = DirectionTo(CurrentTarget);
                Quaternion desired = Quaternion.LookRotation(aimDir, Vector3.up);
                float step = turnSpeedDegrees * Time.deltaTime;
                aimPivot.rotation = Quaternion.RotateTowards(aimPivot.rotation, desired, step);
            }

            if (autoFire)
            {
                float angle = Vector3.Angle(forwardReference.forward, DirectionTo(CurrentTarget));
                SetFiring(angle <= fireAngleTolerance);
            }
            else
            {
                SetFiring(false);
            }
        }

        /// <summary>
        /// Call this with your raw look direction (mouse / joystick / gyro) when
        /// lockOn = false. Returns a direction gently pulled toward the target.
        /// </summary>
        public Vector3 ApplySoftAssist(Vector3 rawDirection)
        {
            if (!autoAimEnabled || lockOn || CurrentTarget == null || rawDirection.sqrMagnitude < 0.0001f)
                return rawDirection;

            Vector3 dir = rawDirection.normalized;
            Vector3 toTarget = DirectionTo(CurrentTarget);
            float angle = Vector3.Angle(dir, toTarget);
            if (angle > maxAngleDegrees) return dir;

            // Stronger pull when the player is already close to the target
            float closeness = 1f - (angle / maxAngleDegrees);
            float blend = Mathf.Clamp01(assistStrength * closeness);
            return Vector3.Slerp(dir, toTarget, blend).normalized;
        }

        public void SetEnabled(bool value) => autoAimEnabled = value;
        public void SetLockOn(bool value) => lockOn = value;
        public void SetAssistStrength(float value) => assistStrength = Mathf.Clamp01(value);

        private Transform AcquireBestTarget()
        {
            Vector3 origin = aimPivot.position;
            Vector3 forward = forwardReference.forward;
            float cosLimit = Mathf.Cos(maxAngleDegrees * Mathf.Deg2Rad);

            int count = Physics.OverlapSphereNonAlloc(origin, maxRange, _buffer, enemyLayer);
            Transform best = null;
            float bestScore = float.MaxValue;

            for (int i = 0; i < count; i++)
            {
                Collider col = _buffer[i];
                if (col == null) continue;
                Transform t = col.transform.root;
                if (t == transform.root) continue;

                Vector3 targetPos = col.bounds.center;
                Vector3 delta = targetPos - origin;
                float dist = delta.magnitude;
                if (dist < 0.01f || dist > maxRange) continue;

                Vector3 dir = delta / dist;
                if (Vector3.Dot(forward, dir) < cosLimit) continue;

                if (requireLineOfSight && !HasLineOfSight(origin, targetPos)) continue;

                // Prefer targets near the crosshair, then closer ones
                float score = Vector3.Angle(forward, dir) + dist * 0.15f;
                if (score < bestScore)
                {
                    bestScore = score;
                    best = t;
                }
            }
            return best;
        }

        private bool HasLineOfSight(Vector3 origin, Vector3 targetPos)
        {
            Vector3 delta = targetPos - origin;
            float dist = delta.magnitude;
            if (dist <= 0.01f) return true;

            // obstacleLayer should contain only walls/cover (NOT the enemy layer).
            Ray ray = new Ray(origin, delta / dist);
            return !Physics.Raycast(ray, dist - 0.25f, obstacleLayer, QueryTriggerInteraction.Ignore);
        }

        private Vector3 DirectionTo(Transform target)
        {
            Vector3 targetPos = target.position + Vector3.up * 1.2f; // approximate chest height
            return (targetPos - aimPivot.position).normalized;
        }

        private void SetTarget(Transform next)
        {
            if (CurrentTarget == next) return;
            CurrentTarget = next;
            onTargetChanged?.Invoke(next);
        }

        private void SetFiring(bool value)
        {
            if (_firing == value) return;
            _firing = value;
            if (value) onFireDown?.Invoke();
            else onFireUp?.Invoke();
        }

        private void OnDrawGizmosSelected()
        {
            if (aimPivot == null) aimPivot = transform;
            if (forwardReference == null) forwardReference = aimPivot;

            Gizmos.color = new Color(0f, 1f, 0.5f, 0.25f);
            Gizmos.DrawWireSphere(aimPivot.position, maxRange);

            Vector3 fwd = forwardReference.forward;
            Vector3 right = Vector3.Cross(Vector3.up, fwd).normalized;
            Vector3 up = Vector3.Cross(fwd, right).normalized;
            float radius = Mathf.Sin(maxAngleDegrees * Mathf.Deg2Rad) * maxRange;
            float depth = Mathf.Cos(maxAngleDegrees * Mathf.Deg2Rad) * maxRange;

            Gizmos.color = Color.cyan;
            for (int i = 0; i < 8; i++)
            {
                float a = i * Mathf.PI / 4f;
                Vector3 offset = (right * Mathf.Cos(a) + up * Mathf.Sin(a)) * radius;
                Gizmos.DrawLine(aimPivot.position, aimPivot.position + fwd * depth + offset);
            }

            if (CurrentTarget != null)
            {
                Gizmos.color = Color.red;
                Gizmos.DrawLine(aimPivot.position, CurrentTarget.position + Vector3.up * 1.2f);
            }
        }
    }
}
