import { useState, useEffect, useRef, useCallback } from 'react';

/* ====================== 常量 ====================== */

const MODES = {
  focus: { label: '专注', duration: 25, icon: '🍅' },
  'short-break': { label: '短休息', duration: 5, icon: '☕' },
  'long-break': { label: '长休息', duration: 15, icon: '🌙' },
};

const CIRCUMFERENCE = 2 * Math.PI * 120;

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/* ====================== 音效 ====================== */

function playNotification() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.3, ctx.currentTime + i * 0.15);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + i * 0.15 + 0.4);
      osc.start(ctx.currentTime + i * 0.15);
      osc.stop(ctx.currentTime + i * 0.15 + 0.4);
    });
  } catch (_) {}
}

/* ====================== 主组件 ====================== */

export default function App() {
  /* ---------- 状态 ---------- */
  const [mode, setMode] = useState('focus');
  const [timeLeft, setTimeLeft] = useState(25 * 60);
  const [totalTime, setTotalTime] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [completedPomodoros, setCompletedPomodoros] = useState(0);
  const [streak, setStreak] = useState(0);
  const [totalMinutes, setTotalMinutes] = useState(0);
  const [sessionCount, setSessionCount] = useState(0);
  const [durations, setDurations] = useState({
    focus: 25,
    'short-break': 5,
    'long-break': 15,
  });
  const [autoStart, setAutoStart] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const [isTopmost, setIsTopmost] = useState(false);

  /* ---------- Refs（用于避免闭包过期问题） ---------- */
  const isRunningRef = useRef(false);
  const modeRef = useRef(mode);
  const timeLeftRef = useRef(timeLeft);
  const totalTimeRef = useRef(totalTime);
  const autoStartRef = useRef(autoStart);
  const completedRef = useRef(completedPomodoros);
  const totalMinRef = useRef(totalMinutes);
  const sessionCountRef = useRef(sessionCount);
  const timerIdRef = useRef(null);
  const finishSessionRef = useRef(null);

  // 同步所有 ref
  useEffect(() => {
    isRunningRef.current = isRunning;
    modeRef.current = mode;
    timeLeftRef.current = timeLeft;
    totalTimeRef.current = totalTime;
    autoStartRef.current = autoStart;
    completedRef.current = completedPomodoros;
    totalMinRef.current = totalMinutes;
    sessionCountRef.current = sessionCount;
  });

  /* ====================== 计时器状态机 ====================== */

  /** 获取当前模式的秒数（支持自定义时长） */
  const getDuration = useCallback((m) => {
    return Math.max(60, (durations[m] || MODES[m].duration) * 60);
  }, [durations]);

  /** 停止计时 */
  const stopTimer = useCallback(() => {
    if (timerIdRef.current) {
      clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
    setIsRunning(false);
  }, []);

  /** 开始计时 */
  const startTimer = useCallback(() => {
    if (timerIdRef.current) return;
    setIsRunning(true);
  }, []);

  /** 开始/暂停切换 */
  const toggleTimer = useCallback(() => {
    if (isRunningRef.current) {
      stopTimer();
    } else {
      // 如果归零则重置
      if (timeLeftRef.current <= 0) {
        const d = getDuration(modeRef.current);
        setTimeLeft(d);
        setTotalTime(d);
      }
      startTimer();
    }
  }, [stopTimer, startTimer, getDuration]);

  /** 重置 */
  const resetTimer = useCallback(() => {
    stopTimer();
    const d = getDuration(modeRef.current);
    setTimeLeft(d);
    setTotalTime(d);
  }, [stopTimer, getDuration]);

  /** 完成一个会话 */
  const finishSession = useCallback(() => {
    playNotification();

    const currentMode = modeRef.current;
    const currentTotalTime = totalTimeRef.current;
    const isAutoStart = autoStartRef.current;
    const nextCompleted = completedRef.current + 1;
    const nextTotalMin = totalMinRef.current + Math.round(currentTotalTime / 60);
    const nextSessionCount = sessionCountRef.current + 1;

    // 更新统计
    setCompletedPomodoros(nextCompleted);
    setStreak((s) => s + 1);
    setTotalMinutes(nextTotalMin);
    setSessionCount(nextSessionCount);

    if (currentMode === 'focus') {
      // 专注结束 → 切换到休息
      const nextMode = nextSessionCount % 4 === 0 ? 'long-break' : 'short-break';
      const d = getDuration(nextMode);
      setMode(nextMode);
      setTimeLeft(d);
      setTotalTime(d);

      if (window.electronAPI) {
        window.electronAPI.showNotification(
          '🍅 专注完成！',
          `已完成 ${nextCompleted} 个番茄钟`
        );
      }

      if (isAutoStart) {
        setTimeout(() => timerIdRef.current || setIsRunning(true), 1000);
      }
    } else {
      // 休息结束 → 回到专注
      const d = getDuration('focus');
      setMode('focus');
      setTimeLeft(d);
      setTotalTime(d);

      if (window.electronAPI) {
        window.electronAPI.showNotification('☕ 休息结束！', '该继续专注了');
      }

      if (isAutoStart) {
        setTimeout(() => timerIdRef.current || setIsRunning(true), 1000);
      }
    }
  }, [getDuration]);

  // 保存 finishSession 引用
  finishSessionRef.current = finishSession;

  /**
   * 核心计时 useEffect
   * 当 isRunning 变为 true 时启动 interval，每秒递减
   */
  useEffect(() => {
    if (!isRunning) {
      if (timerIdRef.current) {
        clearInterval(timerIdRef.current);
        timerIdRef.current = null;
      }
      return;
    }

    timerIdRef.current = setInterval(() => {
      const remaining = timeLeftRef.current - 1;
      timeLeftRef.current = remaining;

      if (remaining <= 0) {
        clearInterval(timerIdRef.current);
        timerIdRef.current = null;
        setTimeLeft(0);
        setIsRunning(false);
        // 延迟执行确保所有 state 已更新
        setTimeout(() => finishSessionRef.current?.(), 50);
      } else {
        setTimeLeft(remaining);
      }
    }, 1000);

    return () => {
      if (timerIdRef.current) clearInterval(timerIdRef.current);
    };
  }, [isRunning]);

  /** 切换模式 */
  const switchMode = useCallback(
    (newMode) => {
      stopTimer();
      setMode(newMode);
      const d = getDuration(newMode);
      setTimeLeft(d);
      setTotalTime(d);
    },
    [stopTimer, getDuration]
  );

  /* ====================== 计算属性 ====================== */

  const modeConfig = MODES[mode];
  const progress = totalTime > 0 ? timeLeft / totalTime : 0;
  const offset = CIRCUMFERENCE * (1 - progress);

  // 各模式对应的颜色
  const modeColors = {
    focus: { glow: 'bg-green-400', glow2: 'bg-emerald-300', ring: 'var(--ring-focus)' },
    'short-break': { glow: 'bg-blue-400', glow2: 'bg-cyan-400', ring: 'var(--ring-short)' },
    'long-break': { glow: 'bg-purple-400', glow2: 'bg-violet-400', ring: 'var(--ring-long)' },
  };
  const colors = modeColors[mode];

  /* ====================== 主题 & 窗口控制 ====================== */

  const toggleTopmost = () => {
    const next = !isTopmost;
    setIsTopmost(next);
    if (window.electronAPI) window.electronAPI.setAlwaysOnTop(next);
  };

  const toggleTheme = () => setIsDark((d) => !d);

  /* ====================== 键盘快捷键 ====================== */

  useEffect(() => {
    const handler = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); toggleTimer(); }
      if (e.key === 'r' || e.key === 'R') resetTimer();
      if (e.key === '1') switchMode('focus');
      if (e.key === '2') switchMode('short-break');
      if (e.key === '3') switchMode('long-break');
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [toggleTimer, resetTimer, switchMode]);

  /* ====================== 渲染 ====================== */

  return (
    <div className={`w-screen h-screen ${isDark ? 'dark' : ''}`}>
      <div className="relative w-full h-full overflow-hidden rounded-[20px]">
        {/* 背景 */}
        <div
          className="absolute inset-0 transition-colors duration-700"
          style={{ backgroundColor: 'var(--bg-page)' }}
        />

        {/* 光晕装饰 */}
        <div
          className={`absolute -top-20 -left-20 w-64 h-64 rounded-full blur-3xl opacity-30 transition-all duration-700 ${colors.glow}`}
        />
        <div
          className={`absolute -bottom-20 -right-20 w-72 h-72 rounded-full blur-3xl opacity-20 transition-all duration-700 ${colors.glow2}`}
        />

        {/* 毛玻璃面板 */}
        <div className="relative z-10 w-full h-full flex flex-col glass">
          {/* ===== 标题栏（包含窗口拖动区域） ===== */}
          <div
            className="flex items-center justify-between px-4 pt-3 pb-2 flex-shrink-0"
            style={{ WebkitAppRegion: 'drag', appRegion: 'drag' }}
          >
            <div className="flex items-center gap-2 cursor-default">
              <span className="text-base leading-none">🍉</span>
              <span
                className="text-xs font-medium tracking-wide"
                style={{ color: 'var(--text-secondary)' }}
              >
                西瓜钟
              </span>
            </div>
            {/* 右侧按钮：不参与窗口拖动 */}
            <div
              className="flex items-center gap-2"
              style={{ WebkitAppRegion: 'no-drag', appRegion: 'no-drag' }}
            >
              <button
                onClick={toggleTopmost}
                className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs spring-fast ${
                  isTopmost
                    ? 'text-blue-400 bg-blue-400/20'
                    : 'text-gray-500 hover:text-gray-300 hover:bg-white/10'
                }`}
                title={isTopmost ? '取消置顶' : '窗口置顶'}
              >
                📌
              </button>
              <button
                onClick={toggleTheme}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-xs spring-fast text-gray-500 hover:text-gray-300 hover:bg-white/10"
                title="切换主题"
              >
                {isDark ? '☀️' : '🌙'}
              </button>
              {/* 最小化 */}
              <button
                onClick={() => window.electronAPI?.minimizeApp()}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-base spring-fast text-gray-500 hover:text-gray-200 hover:bg-white/10"
                title="最小化"
              >
                ─
              </button>
              {/* 关闭 */}
              <button
                onClick={() => window.electronAPI?.closeApp()}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-base spring-fast text-gray-500 hover:text-white hover:bg-red-500/80"
                title="关闭"
              >
                ✕
              </button>
            </div>
          </div>

          {/* ===== 模式选择 ===== */}
          <div className="flex justify-center gap-2 px-6 pt-2 pb-3 flex-shrink-0">
            {Object.entries(MODES).map(([key, cfg]) => {
              const isActive = mode === key;
              return (
                <button
                  key={key}
                  onClick={() => switchMode(key)}
                  className={`relative px-4 py-1.5 rounded-full text-xs font-medium spring-fast ${
                    isActive ? 'text-white shadow-md' : 'text-gray-400 hover:text-gray-300'
                  }`}
                  style={isActive ? { backgroundColor: modeColors[key].ring } : { backgroundColor: 'transparent' }}
                >
                  {cfg.icon} {cfg.label}
                </button>
              );
            })}
          </div>

          {/* ===== 环形计时器 ===== */}
          <div className="flex-1 flex items-center justify-center min-h-0">
            <div className="relative w-[260px] h-[260px] flex items-center justify-center">
              <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 260 260">
                <circle cx="130" cy="130" r="120" fill="none" stroke="currentColor" strokeWidth="4"
                  className="text-gray-200 dark:text-gray-800" />
                <circle cx="130" cy="130" r="120" fill="none" strokeWidth="5" strokeLinecap="round"
                  className="ring-progress"
                  style={{
                    stroke: colors.ring,
                    strokeDasharray: CIRCUMFERENCE,
                    strokeDashoffset: offset,
                    filter: 'drop-shadow(0 0 8px rgba(74,222,128,0.3))',
                  }}
                />
              </svg>

              <div className="flex flex-col items-center gap-1 z-10">
                <div
                  className="text-[3.5rem] font-light tracking-[3px] leading-none spring-transition"
                  style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}
                >
                  {formatTime(timeLeft)}
                </div>
                <div
                  className="text-xs tracking-[2px] font-medium spring-transition"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {modeConfig.label.toUpperCase()}
                </div>
                <div className="flex items-center gap-3 mt-3">
                  <button
                    onClick={toggleTimer}
                    className={`w-14 h-14 rounded-full flex items-center justify-center spring-fast shadow-lg ${
                      isRunning ? 'bg-amber-400 hover:bg-amber-500' : 'bg-green-400 hover:bg-green-500'
                    }`}
                  >
                    <span className="text-white text-xl leading-none ml-0.5">
                      {isRunning ? '⏸' : '▶'}
                    </span>
                  </button>
                  <button
                    onClick={resetTimer}
                    className="w-9 h-9 rounded-full flex items-center justify-center spring-fast text-gray-400 hover:text-gray-300 bg-gray-200/50 dark:bg-gray-700/50 hover:bg-gray-300/50 dark:hover:bg-gray-600/50"
                    title="重置"
                  >
                    ↺
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* ===== 统计 ===== */}
          <div className="flex items-center justify-center gap-6 px-6 py-2.5 flex-shrink-0">
            {[
              { value: completedPomodoros, label: '已完成' },
              { value: streak, label: '连续专注' },
              { value: totalMinutes, label: '总分钟' },
            ].map((item, i) => (
              <div key={item.label} className="flex items-center gap-6">
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-lg font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {item.value}
                  </span>
                  <span className="text-[10px] tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                    {item.label}
                  </span>
                </div>
                {i < 2 && <div className="w-px h-8 bg-gray-300/50 dark:bg-gray-600/50" />}
              </div>
            ))}
          </div>

          {/* ===== 设置 ===== */}
          <div className="flex items-center justify-center gap-4 px-6 pb-4 pt-1 flex-shrink-0 flex-wrap">
            {Object.entries({ focus: '专注', 'short-break': '短休', 'long-break': '长休' }).map(([key, label]) => (
              <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>{label}</span>
                <input
                  type="number"
                  min="1" max="120"
                  value={durations[key]}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(120, parseInt(e.target.value) || 1));
                    setDurations((prev) => ({ ...prev, [key]: val }));
                    // 如果当前模式没在运行，立即应用新时长
                    if (key === mode && !isRunningRef.current) {
                      const d = val * 60;
                      setTimeLeft(d);
                      setTotalTime(d);
                    }
                  }}
                  className="w-11 h-7 rounded-md text-xs text-center outline-none spring-fast bg-gray-200/50 dark:bg-gray-700/50 border border-gray-300/30 dark:border-gray-600/30 focus:border-green-400"
                  style={{ color: 'var(--text-primary)' }}
                />
                <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>分</span>
              </label>
            ))}
            <label className="flex items-center gap-1.5 cursor-pointer ml-1">
              <input
                type="checkbox"
                checked={autoStart}
                onChange={(e) => setAutoStart(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-green-400 cursor-pointer"
              />
              <span className="text-[11px] whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>自动</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
