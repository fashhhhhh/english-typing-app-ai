/** 设备未安装语音或浏览器限制自动播放时，让用户手动重试。 */
export function speakEnglish(text: string, rate = 0.92, onFailure?: () => void, british = false) {
  try {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      onFailure?.();
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = british ? 'en-GB' : 'en-US';
    utterance.rate = rate;
    utterance.onerror = event => {
      if (event.error !== 'interrupted' && event.error !== 'canceled') onFailure?.();
    };
    synth.speak(utterance);
  } catch { onFailure?.(); }
}
