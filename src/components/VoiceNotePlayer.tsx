import { useState, useRef, useEffect } from 'react';
import { Play, Pause, Volume2 } from 'lucide-react';

interface VoiceNotePlayerProps {
  audioSrc: string;
  duration?: number;
}

export function VoiceNotePlayer({ audioSrc, duration = 0 }: VoiceNotePlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(duration);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio(audioSrc);
    audioRef.current = audio;

    audio.onloadedmetadata = () => {
      if (audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
        setTotalDuration(Math.round(audio.duration));
      }
    };

    audio.ontimeupdate = () => {
      setCurrentTime(audio.currentTime);
    };

    audio.onended = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    return () => {
      audio.pause();
      audio.src = '';
    };
  }, [audioSrc]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => setIsPlaying(true)).catch((e) => console.warn('Play error:', e));
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progress = totalDuration > 0 ? (currentTime / totalDuration) * 100 : 0;

  // Waveform bars simulation
  const barHeights = [40, 65, 85, 45, 90, 70, 30, 95, 60, 80, 45, 75, 55, 90, 65, 40, 80, 60, 50, 70];

  return (
    <div className="flex items-center gap-3 bg-slate-800/80 hover:bg-slate-800 transition-colors rounded-2xl p-2.5 max-w-xs border border-slate-700/50 shadow-sm">
      <button
        onClick={togglePlay}
        className="w-10 h-10 rounded-full bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white flex items-center justify-center transition shrink-0 shadow-md shadow-indigo-600/30"
        title={isPlaying ? 'Pause voice message' : 'Play voice message'}
      >
        {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
      </button>

      <div className="flex-1 min-w-[130px]">
        {/* Animated / Static Waveform bars */}
        <div className="flex items-center gap-[3px] h-7 cursor-pointer" onClick={(e) => {
          if (!audioRef.current || totalDuration <= 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const clickX = e.clientX - rect.left;
          const percent = clickX / rect.width;
          audioRef.current.currentTime = percent * totalDuration;
        }}>
          {barHeights.map((height, idx) => {
            const barProgress = (idx / barHeights.length) * 100;
            const isFilled = progress >= barProgress;
            return (
              <span
                key={idx}
                style={{ height: `${height}%` }}
                className={`w-[3px] rounded-full transition-colors ${
                  isFilled ? 'bg-indigo-400' : 'bg-slate-600'
                } ${isPlaying && isFilled ? 'opacity-100' : 'opacity-80'}`}
              />
            );
          })}
        </div>

        <div className="flex justify-between items-center text-[11px] text-slate-400 mt-0.5 font-mono">
          <span>{formatTime(currentTime)}</span>
          <span className="flex items-center gap-1">
            <Volume2 className="w-3 h-3 text-slate-500" />
            {formatTime(totalDuration || duration)}
          </span>
        </div>
      </div>
    </div>
  );
}
