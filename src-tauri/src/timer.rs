use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Work,
    ShortBreak,
    LongBreak,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub work_minutes: u32,
    pub short_break_minutes: u32,
    pub long_break_minutes: u32,
    pub pomodoros_before_long_break: u32,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            work_minutes: 25,
            short_break_minutes: 5,
            long_break_minutes: 15,
            pomodoros_before_long_break: 4,
        }
    }
}

impl Settings {
    pub fn clamped(self) -> Self {
        Self {
            work_minutes: self.work_minutes.clamp(1, 180),
            short_break_minutes: self.short_break_minutes.clamp(1, 60),
            long_break_minutes: self.long_break_minutes.clamp(1, 120),
            pomodoros_before_long_break: self.pomodoros_before_long_break.clamp(1, 12),
        }
    }

    pub fn minutes(&self, phase: Phase) -> u32 {
        match phase {
            Phase::Work => self.work_minutes,
            Phase::ShortBreak => self.short_break_minutes,
            Phase::LongBreak => self.long_break_minutes,
        }
        .max(1)
    }

    pub fn duration(&self, phase: Phase) -> Duration {
        Duration::from_secs(u64::from(self.minutes(phase)) * 60)
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub phase: Phase,
    pub remaining_secs: u64,
    pub total_secs: u64,
    pub running: bool,
    pub completed: u32,
}

#[derive(Clone, Debug)]
pub struct Timer {
    phase: Phase,
    completed: u32,
    remaining: Duration,
    total: Duration,
    ends_at: Option<Instant>,
    started: bool,
}

impl Timer {
    pub fn new(settings: &Settings) -> Self {
        let total = settings.duration(Phase::Work);
        Self {
            phase: Phase::Work,
            completed: 0,
            remaining: total,
            total,
            ends_at: None,
            started: false,
        }
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    pub fn has_started(&self) -> bool {
        self.started
    }

    pub fn is_running(&self) -> bool {
        self.ends_at.is_some()
    }

    pub fn remaining(&self, now: Instant) -> Duration {
        match self.ends_at {
            Some(end) => end.saturating_duration_since(now),
            None => self.remaining,
        }
    }

    pub fn start(&mut self, now: Instant) -> bool {
        if self.is_running() {
            return false;
        }
        let fresh = !self.started;
        self.started = true;
        self.ends_at = Some(now + self.remaining);
        fresh
    }

    pub fn pause(&mut self, now: Instant) {
        if let Some(end) = self.ends_at.take() {
            self.remaining = end.saturating_duration_since(now);
        }
    }

    pub fn reset(&mut self, settings: &Settings) {
        *self = Self::new(settings);
    }

    pub fn advance(&mut self, settings: &Settings, now: Instant) -> Phase {
        self.phase = match self.phase {
            Phase::Work => {
                self.completed += 1;
                if self
                    .completed
                    .is_multiple_of(settings.pomodoros_before_long_break.max(1))
                {
                    Phase::LongBreak
                } else {
                    Phase::ShortBreak
                }
            }
            Phase::ShortBreak | Phase::LongBreak => Phase::Work,
        };
        self.total = settings.duration(self.phase);
        self.remaining = self.total;
        self.started = true;
        self.ends_at = Some(now + self.total);
        self.phase
    }

    pub fn tick(&mut self, settings: &Settings, now: Instant) -> Option<Phase> {
        if self.is_running() && self.remaining(now).is_zero() {
            Some(self.advance(settings, now))
        } else {
            None
        }
    }

    pub fn snapshot(&self, now: Instant) -> Snapshot {
        let remaining_ms = self.remaining(now).as_millis() as u64;
        Snapshot {
            phase: self.phase,
            remaining_secs: remaining_ms.div_ceil(1000),
            total_secs: self.total.as_secs(),
            running: self.is_running(),
            completed: self.completed,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings() -> Settings {
        Settings {
            work_minutes: 25,
            short_break_minutes: 5,
            long_break_minutes: 15,
            pomodoros_before_long_break: 3,
        }
    }

    #[test]
    fn starts_idle_on_work() {
        let t = Timer::new(&settings());
        let s = t.snapshot(Instant::now());
        assert_eq!(s.phase, Phase::Work);
        assert_eq!(s.remaining_secs, 25 * 60);
        assert!(!s.running);
    }

    #[test]
    fn first_start_is_fresh_resume_is_not() {
        let mut t = Timer::new(&settings());
        let now = Instant::now();
        assert!(t.start(now));
        t.pause(now + Duration::from_secs(10));
        assert!(!t.start(now + Duration::from_secs(20)));
    }

    #[test]
    fn pause_keeps_remaining_time() {
        let mut t = Timer::new(&settings());
        let now = Instant::now();
        t.start(now);
        t.pause(now + Duration::from_secs(60));
        let later = now + Duration::from_secs(600);
        assert_eq!(t.remaining(later), Duration::from_secs(24 * 60));
    }

    #[test]
    fn cycles_short_breaks_then_long_break() {
        let s = settings();
        let mut t = Timer::new(&s);
        let now = Instant::now();
        let mut phases = Vec::new();
        for _ in 0..6 {
            phases.push(t.advance(&s, now));
        }
        assert_eq!(
            phases,
            vec![
                Phase::ShortBreak,
                Phase::Work,
                Phase::ShortBreak,
                Phase::Work,
                Phase::LongBreak,
                Phase::Work
            ]
        );
    }

    #[test]
    fn tick_advances_when_time_is_up() {
        let s = settings();
        let mut t = Timer::new(&s);
        let now = Instant::now();
        t.start(now);
        assert_eq!(t.tick(&s, now + Duration::from_secs(60)), None);
        let done = now + Duration::from_secs(25 * 60);
        assert_eq!(t.tick(&s, done), Some(Phase::ShortBreak));
        assert_eq!(t.remaining(done), Duration::from_secs(5 * 60));
        assert!(t.is_running());
    }

    #[test]
    fn tick_does_nothing_while_paused() {
        let s = settings();
        let mut t = Timer::new(&s);
        assert_eq!(t.tick(&s, Instant::now() + Duration::from_secs(9999)), None);
    }

    #[test]
    fn clamps_bad_settings() {
        let s = Settings {
            work_minutes: 0,
            short_break_minutes: 999,
            long_break_minutes: 0,
            pomodoros_before_long_break: 0,
        }
        .clamped();
        assert_eq!(s.work_minutes, 1);
        assert_eq!(s.short_break_minutes, 60);
        assert_eq!(s.long_break_minutes, 1);
        assert_eq!(s.pomodoros_before_long_break, 1);
    }
}
