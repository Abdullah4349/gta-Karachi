using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace Karachi.UI
{
    /// <summary>
    /// Lightweight UI polyline used to draw a road route over the full-city map.
    /// Put it on a stretched RectTransform that matches the map RawImage bounds.
    /// </summary>
    [RequireComponent(typeof(CanvasRenderer))]
    public sealed class KarachiMapRouteGraphic : MaskableGraphic
    {
        [Min(1f)]
        public float lineWidth = 5f;

        private readonly List<Vector2> _normalizedPoints = new List<Vector2>();

        protected override void Awake()
        {
            base.Awake();
            color = new Color(0.06f, 0.48f, 0.96f, 0.96f);
            raycastTarget = false;
        }

        public void SetNormalizedPoints(IList<Vector2> points)
        {
            _normalizedPoints.Clear();
            if (points != null)
            {
                for (int i = 0; i < points.Count; i++)
                    _normalizedPoints.Add(points[i]);
            }
            enabled = _normalizedPoints.Count >= 2;
            SetVerticesDirty();
        }

        public void Clear()
        {
            _normalizedPoints.Clear();
            enabled = false;
            SetVerticesDirty();
        }

        protected override void OnPopulateMesh(VertexHelper vertexHelper)
        {
            vertexHelper.Clear();
            if (_normalizedPoints.Count < 2) return;

            Rect rect = rectTransform.rect;
            for (int i = 1; i < _normalizedPoints.Count; i++)
            {
                Vector2 a = new Vector2(
                    rect.xMin + _normalizedPoints[i - 1].x * rect.width,
                    rect.yMin + _normalizedPoints[i - 1].y * rect.height);
                Vector2 b = new Vector2(
                    rect.xMin + _normalizedPoints[i].x * rect.width,
                    rect.yMin + _normalizedPoints[i].y * rect.height);

                Vector2 direction = b - a;
                if (direction.sqrMagnitude < 0.01f) continue;

                Vector2 normal = new Vector2(-direction.y, direction.x).normalized * (lineWidth * 0.5f);
                int first = vertexHelper.currentVertCount;

                UIVertex vertex = UIVertex.simpleVert;
                vertex.color = color;

                vertex.position = a + normal;
                vertexHelper.AddVert(vertex);
                vertex.position = a - normal;
                vertexHelper.AddVert(vertex);
                vertex.position = b - normal;
                vertexHelper.AddVert(vertex);
                vertex.position = b + normal;
                vertexHelper.AddVert(vertex);

                vertexHelper.AddTriangle(first, first + 1, first + 2);
                vertexHelper.AddTriangle(first, first + 2, first + 3);
            }
        }
    }
}
