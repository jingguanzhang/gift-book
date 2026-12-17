/**
 * 填充中文语音音色下拉框
 * @param {HTMLSelectElement|null} selectEl
 * @param {import("../services/speechService.js").SpeechService} speechService
 * @param {string} [selectedValue]
 */
export function populateVoiceSelect(selectEl, speechService, selectedValue = selectEl?.value || "") {
  if (!selectEl) return;
  if (!speechService.isSupported()) {
    selectEl.innerHTML = '<option value="">设备不支持语音</option>';
    return;
  }

  const voices = speechService.getChineseVoices();
  const fragment = document.createDocumentFragment();

  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = voices.length === 0 ? "默认音色（未检测到中文语音包）" : "默认音色";
  fragment.appendChild(defaultOpt);

  let matched = false;
  for (const voice of voices) {
    const opt = document.createElement("option");
    opt.value = voice.name;
    opt.textContent = `${voice.name} (${voice.lang})`;
    if (voice.name === selectedValue) {
      opt.selected = true;
      matched = true;
    }
    fragment.appendChild(opt);
  }

  if (!matched) defaultOpt.selected = true;
  selectEl.replaceChildren(fragment);
}
