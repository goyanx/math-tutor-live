export type LevelMeter = {
  read: () => number;
  stop: () => void;
};

export function meterStream(stream: MediaStream): LevelMeter | null {
  const track = stream.getAudioTracks()[0];
  if (!track) return null;
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  return {
    read() {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      return Math.min(1, Math.sqrt(sum / data.length) * 3.2);
    },
    stop() {
      source.disconnect();
      void ctx.close();
    },
  };
}
