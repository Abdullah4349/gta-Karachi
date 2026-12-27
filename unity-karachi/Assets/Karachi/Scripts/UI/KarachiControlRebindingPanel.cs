using System.Collections;
using System.Collections.Generic;
using Karachi.Core;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.Events;

namespace Karachi.UI
{
    /// <summary>Runtime UI for rebinding keyboard/gamepad actions and restoring defaults.</summary>
    public sealed class KarachiControlRebindingPanel : MonoBehaviour
    {
        [System.Serializable]
        public sealed class RebindRow
        {
            public string actionName;
            public int bindingIndex;
            public Button button;
            public Text label;
        }

        public GameObject panelRoot;
        public Text statusText;
        public Button closeButton;
        public Button resetAllButton;
        public List<RebindRow> rows = new List<RebindRow>();

        private readonly HashSet<Button> _wiredButtons = new HashSet<Button>();

        private void Awake()
        {
            if (panelRoot == null) panelRoot = gameObject;
        }

        private void OnEnable()
        {
            Initialize();
        }

        public void Initialize()
        {
            if (panelRoot == null) panelRoot = gameObject;
            WireButtons();
            RefreshLabels();
        }

        private void WireButtons()
        {
            Wire(closeButton, ClosePanel);
            Wire(resetAllButton, ResetAll);
            for (int i = 0; i < rows.Count; i++)
            {
                int rowIndex = i;
                if (rows[i] != null && rows[i].button != null)
                    Wire(rows[i].button, () => BeginRebind(rowIndex));
            }
        }

        private void Wire(Button button, UnityAction action)
        {
            if (button != null && _wiredButtons.Add(button))
                button.onClick.AddListener(action);
        }

        public void TogglePanel()
        {
            if (panelRoot == null) panelRoot = gameObject;
            panelRoot.SetActive(!panelRoot.activeSelf);
            if (panelRoot.activeSelf) RefreshLabels();
        }

        public void OpenPanel()
        {
            if (panelRoot == null) panelRoot = gameObject;
            panelRoot.SetActive(true);
            RefreshLabels();
        }

        public void ClosePanel()
        {
            if (KarachiInputService.IsRebinding)
                return;
            if (panelRoot == null) panelRoot = gameObject;
            panelRoot.SetActive(false);
        }

        private void BeginRebind(int rowIndex)
        {
            if (rowIndex < 0 || rowIndex >= rows.Count || rows[rowIndex] == null)
                return;

            RebindRow row = rows[rowIndex];
            if (KarachiInputService.IsRebinding)
                return;

            bool started = KarachiInputService.BeginRebinding(row.actionName, row.bindingIndex);
            if (!started)
            {
                SetStatus("Unable to rebind " + row.actionName + ".");
                return;
            }

            if (row.button != null) row.button.interactable = false;
            SetStatus("Press a key or controller button for " + row.actionName + ". Press Escape to cancel.");
            StartCoroutine(WaitForRebind(rowIndex));
        }

        private IEnumerator WaitForRebind(int rowIndex)
        {
            while (KarachiInputService.IsRebinding)
                yield return null;

            if (rowIndex >= 0 && rowIndex < rows.Count && rows[rowIndex] != null &&
                rows[rowIndex].button != null)
                rows[rowIndex].button.interactable = true;

            RefreshLabels();
            SetStatus(KarachiInputService.LastRebindMessage);
        }

        private void ResetAll()
        {
            if (KarachiInputService.IsRebinding)
                return;

            for (int i = 0; i < rows.Count; i++)
            {
                RebindRow row = rows[i];
                if (row != null)
                    KarachiInputService.ResetBinding(row.actionName, row.bindingIndex);
            }

            RefreshLabels();
            SetStatus("Default controls restored.");
        }

        private void RefreshLabels()
        {
            for (int i = 0; i < rows.Count; i++)
            {
                RebindRow row = rows[i];
                if (row == null || row.label == null) continue;
                row.label.text = row.actionName + "  [" +
                    KarachiInputService.GetBindingDisplayString(row.actionName, row.bindingIndex) + "]";
            }
        }

        private void SetStatus(string message)
        {
            if (statusText != null) statusText.text = message ?? string.Empty;
        }
    }
}