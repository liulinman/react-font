import type { LearningMode } from "../contracts/activity-contract";
import { MODE_LABELS, MODE_ORDER } from "../shared/modeLabels";
import type { LearningModeCapabilityV1 } from "../contracts/learning-session";

const MODE_DESCRIPTIONS: Record<LearningMode, string> = {
  root_family: "通过词根和相关词记忆",
  micro_scene: "在 AI 短文里练习用词",
  confusion: "分辨容易混淆的词",
  listening: "听音选义，再听写单词",
  output: "根据提示写出单词",
};

export interface LearningModePickerProps {
  pickerRef: React.Ref<HTMLFieldSetElement>;
  disabled: boolean;
  capabilities: LearningModeCapabilityV1[];
  selectedModes: LearningMode[];
  onChange(modes: LearningMode[]): void;
}

function visibleCapabilityReason(reason?: string) {
  const normalizedReason = reason?.trim();
  if (
    !normalizedReason ||
    normalizedReason === "即将开放" ||
    normalizedReason.startsWith("LEARNING_MODE_")
  ) {
    return undefined;
  }
  return normalizedReason;
}

export function LearningModePicker({
  capabilities,
  pickerRef,
  disabled,
  selectedModes,
  onChange,
}: LearningModePickerProps) {
  const capabilityByMode = new Map(
    capabilities.map((capability) => [capability.mode, capability]),
  );

  const toggleMode = (mode: LearningMode, checked: boolean) => {
    const nextModes = checked
      ? MODE_ORDER.filter(
          (candidate) => candidate === mode || selectedModes.includes(candidate),
        )
      : selectedModes.filter((candidate) => candidate !== mode);
    onChange(nextModes);
  };

  return (
    <fieldset ref={pickerRef} disabled={disabled} className="learning-mode-picker">
      <legend>选择练习方式（可多选）</legend>
      <div className="learning-mode-grid">
        {MODE_ORDER.map((mode) => {
          const capability = capabilityByMode.get(mode) ?? {
            mode,
            status: "coming_soon" as const,
          };
          const enabled = capability.status === "enabled";
          const visibleReason = visibleCapabilityReason(capability.reason);
          return (
            <label
              className={`learning-mode-card${
                enabled ? " learning-mode-card-enabled" : " learning-mode-card-disabled"
              }`}
              key={mode}
            >
              <span className="learning-mode-card-heading">
                <input
                  aria-label={MODE_LABELS[mode]}
                  type="checkbox"
                  checked={selectedModes.includes(mode)}
                  disabled={!enabled}
                  onChange={(event) => toggleMode(mode, event.target.checked)}
                />
                <strong>{MODE_LABELS[mode]}</strong>
              </span>
              <span className="learning-mode-status">
                {enabled ? MODE_DESCRIPTIONS[mode] : "即将开放"}
              </span>
              {!enabled && visibleReason ? (
                <span className="learning-mode-reason">{visibleReason}</span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
