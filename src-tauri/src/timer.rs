use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Preparation,
    Work,
    ShortBreak,
    LongBreak,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub session_minutes: u32,
    pub preparation_minutes: u32,
    pub work_minutes: u32,
    pub short_break_minutes: u32,
    pub long_break_minutes: u32,
    pub pomodoros_before_long_break: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct AutoStart {
    pub pomodoros: bool,
    pub breaks: bool,
}

impl Default for AutoStart {
    fn default() -> Self {
        Self {
            pomodoros: false,
            breaks: true,
        }
    }
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            session_minutes: 0,
            preparation_minutes: 0,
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
            session_minutes: self.session_minutes.min(1440),
            preparation_minutes: self.preparation_minutes.min(15),
            work_minutes: self.work_minutes.clamp(1, if self.session_minutes == 0 { 60 } else { self.session_minutes.min(60) }),
            short_break_minutes: self.short_break_minutes.clamp(1, 30),
            long_break_minutes: self.long_break_minutes.clamp(1, 60),
            pomodoros_before_long_break: self.pomodoros_before_long_break.clamp(2, 6),
        }
    }

    pub fn minutes(&self, phase: Phase) -> u32 {
        match phase {
            Phase::Preparation => self.preparation_minutes,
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

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Idle,
    Running,
    Paused,
    Ready,
    Complete,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Segment {
    phase: Phase,
    seconds: u64,
    skipped: bool,
    spent: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub pace: Option<Pace>,
    pub phase: Phase,
    pub status: Status,
    pub remaining_secs: u64,
    pub total_secs: u64,
    pub running: bool,
    pub waiting: bool,
    pub completed: u32,
    pub plan: Vec<Segment>,
    pub index: usize,
    pub unlimited: bool,
    pub cycle: u32,
}

#[derive(Clone, Debug)]
pub struct Timer {
    pace: Option<Pace>,
    status: Status,
    completed: u32,
    cycle: u32,
    since_break: u32,
    manual: Option<Phase>,
    remaining: Duration,
    total: Duration,
    ends_at: Option<Instant>,
    budget: u64,
    plan: Vec<Segment>,
    index: usize,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub enum Pace {
    Gentle,
    Balanced,
    Intensive,
}

impl Timer {
    pub fn smart(minutes: u32, pace: Pace) -> Result<Self, String> {
        if !(1..=1440).contains(&minutes) {
            return Err("Choose between 1 minute and 24 hours".into());
        }
        let (target, short, long, rounds) = match pace {
            Pace::Gentle => (15u32, 5, 15, 3),
            Pace::Balanced => (25, 5, 15, 4),
            Pace::Intensive => (50, 10, 20, 3),
        };
        let mut work = minutes.min(target);
        let mut best = u32::MAX;
        let first = if minutes > 60 { 2 } else { 1 };
        for count in first..=minutes {
            let longer = (count - 1) / rounds;
            let rest = longer * long + (count - 1 - longer) * short;
            let focus = (minutes.saturating_sub(rest) / count).min(target + target / 5);
            if focus == 0 {
                break;
            }
            let unused = minutes - rest - focus * count;
            let score = unused + 3 * focus.abs_diff(target);
            if score < best {
                best = score;
                work = focus;
            }
        }
        let mut timer = Self::new(&Settings {
            session_minutes: minutes,
            preparation_minutes: 0,
            work_minutes: work,
            short_break_minutes: short,
            long_break_minutes: long,
            pomodoros_before_long_break: rounds,
        });
        timer.pace = Some(pace);
        let planned: u64 = timer.plan.iter().map(|item| item.seconds).sum();
        let unused = (timer.budget.saturating_sub(planned) / 60) as usize;
        let rounds = timer.plan.iter().filter(|item| item.phase == Phase::Work).count();
        if unused <= rounds {
            for item in timer.plan.iter_mut().filter(|item| item.phase == Phase::Work).take(unused) {
                item.seconds += 60;
            }
            timer.load_phase();
        }
        Ok(timer)
    }


    pub fn new(settings: &Settings) -> Self {
        let settings = &settings.clone().clamped();
        let mut timer = Self {
            pace: None,
            status: Status::Idle,
            completed: 0,
            cycle: 1,
            since_break: 0,
            manual: None,
            remaining: Duration::ZERO,
            total: Duration::ZERO,
            ends_at: None,
            budget: if settings.session_minutes == 0 {
                0
            } else {
                (u64::from(settings.session_minutes) + u64::from(settings.preparation_minutes)) * 60
            },
            plan: Vec::new(),
            index: 0,
        };
        let first = if settings.preparation_minutes > 0 {
            Phase::Preparation
        } else {
            Phase::Work
        };
        timer.extend(settings, first, 0);
        timer.load_phase();
        timer
    }

    fn extend(&mut self, settings: &Settings, mut phase: Phase, mut count: u32) {
        let used: u64 = self.plan.iter().map(|s| s.seconds).sum();
        let mut left = if self.budget == 0 {
            u64::MAX
        } else {
            self.budget.saturating_sub(used)
        };
        while left > 0 {
            let seconds = settings.duration(phase).as_secs();
            let required = match phase {
                Phase::ShortBreak | Phase::LongBreak => seconds + settings.duration(Phase::Work).as_secs(),
                _ => seconds,
            };
            if left < required {
                break;
            }
            self.plan.push(Segment {
                phase,
                seconds,
                skipped: false,
                spent: 0,
            });
            left -= seconds;
            if self.budget == 0 && phase == Phase::LongBreak {
                break;
            }
            if phase == Phase::LongBreak {
                count = 0;
            }
            if phase == Phase::Work {
                count += 1;
            }
            phase = Self::following(phase, count, settings);
        }
    }

    fn following(phase: Phase, count: u32, settings: &Settings) -> Phase {
        if phase != Phase::Work {
            Phase::Work
        } else if count >= settings.pomodoros_before_long_break {
            Phase::LongBreak
        } else {
            Phase::ShortBreak
        }
    }

    fn load_phase(&mut self) {
        self.total = Duration::from_secs(self.plan[self.index].seconds);
        self.remaining = self.total;
    }

    pub fn select_phase(&mut self, settings: &Settings, phase: Phase) {
        if self.pace.is_some() || phase == self.phase() || self.status == Status::Complete
            || (phase == Phase::Preparation && self.plan[self.index].phase != Phase::Preparation)
        {
            return;
        }
        self.ends_at = None;
        self.status = Status::Ready;
        self.manual = (phase != self.plan[self.index].phase).then_some(phase);
        if self.manual.is_some() {
            self.total = settings.duration(phase);
            self.remaining = self.total;
        } else {
            self.load_phase();
        }
    }

    pub fn apply_settings(&mut self, previous: &Settings, next: &Settings) {
        if previous != next {
            self.reset(next);
        }
    }

    pub fn phase(&self) -> Phase {
        self.manual.unwrap_or(self.plan[self.index].phase)
    }

    pub fn status(&self) -> Status {
        self.status
    }

    pub fn total_minutes(&self) -> u32 {
        (self.total.as_secs() / 60) as u32
    }

    pub fn has_started(&self) -> bool {
        self.status != Status::Idle
    }

    pub fn break_deadline(&self) -> Option<Instant> {
        match self.phase() {
            Phase::ShortBreak | Phase::LongBreak => self.ends_at,
            _ => None,
        }
    }

    pub fn is_running(&self) -> bool {
        self.status == Status::Running
    }

    pub fn remaining(&self, now: Instant) -> Duration {
        self.ends_at
            .map_or(self.remaining, |end| end.saturating_duration_since(now))
    }

    pub fn start(&mut self, now: Instant) -> bool {
        if matches!(self.status, Status::Running | Status::Complete) {
            return false;
        }
        let fresh = matches!(self.status, Status::Idle | Status::Ready);
        self.status = Status::Running;
        self.ends_at = Some(now + self.remaining);
        fresh
    }

    pub fn pause(&mut self, now: Instant) {
        if let Some(end) = self.ends_at.take() {
            self.remaining = end.saturating_duration_since(now);
            self.status = Status::Paused;
        }
    }

    pub fn reset(&mut self, settings: &Settings) {
        *self = Self::new(settings);
    }

    fn advance(
        &mut self,
        settings: &Settings,
        auto: AutoStart,
        now: Instant,
        skipped: bool,
    ) -> Phase {
        let phase = self.phase();
        if self.status == Status::Complete {
            return phase;
        }
        if self.manual.take().is_some() {
            self.ends_at = None;
            self.load_phase();
            self.status = Status::Ready;
            if !skipped {
                return self.phase();
            }
        }
        let phase = self.phase();
        let spent = if skipped {
            self.total.saturating_sub(self.remaining(now))
        } else {
            self.total
        };
        let segment = &mut self.plan[self.index];
        segment.skipped = skipped;
        segment.spent = spent.as_secs();
        if phase == Phase::Work {
            if !skipped || self.pace.is_none() {
                self.completed += 1;
            }
            self.since_break += 1;
        }
        if phase == Phase::LongBreak {
            self.since_break = 0;
            self.cycle += 1;
        }
        self.ends_at = None;
        self.remaining = Duration::ZERO;
        if self.budget != 0 && self.index + 1 == self.plan.len() {
            self.status = Status::Complete;
            return phase;
        }
        self.index += 1;
        if self.index == self.plan.len() {
            self.index = 0;
            self.plan.clear();
            self.extend(settings, Phase::Work, 0);
        }
        self.load_phase();
        self.status = Status::Ready;
        let automatic = if self.phase() == Phase::Work {
            auto.pomodoros && self.pace.is_none()
        } else {
            auto.breaks || self.pace.is_some()
        };
        if automatic {
            self.start(now);
        }
        self.phase()
    }

    pub fn end_break(&mut self, settings: &Settings, auto: AutoStart, now: Instant) -> Phase {
        self.advance(settings, auto, now, self.manual.is_none())
    }

    pub fn skip(&mut self, settings: &Settings, auto: AutoStart, now: Instant) -> Phase {
        self.advance(settings, auto, now, true)
    }

    pub fn tick(&mut self, settings: &Settings, auto: AutoStart, now: Instant) -> Option<Phase> {
        if self.is_running() && self.remaining(now).is_zero() {
            Some(self.advance(settings, auto, now, false))
        } else {
            None
        }
    }

    pub fn snapshot(&self, now: Instant) -> Snapshot {
        Snapshot {
            pace: self.pace,
            phase: self.phase(),
            status: self.status,
            remaining_secs: self.remaining(now).as_millis().div_ceil(1000) as u64,
            total_secs: self.total.as_secs(),
            running: self.is_running(),
            waiting: self.status == Status::Ready,
            completed: self.completed,
            plan: self.plan.clone(),
            index: self.index,
            unlimited: self.budget == 0,
            cycle: self.cycle,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings() -> Settings {
        Settings {
            session_minutes: 0,
            preparation_minutes: 0,
            work_minutes: 25,
            short_break_minutes: 5,
            long_break_minutes: 15,
            pomodoros_before_long_break: 3,
        }
    }

    #[test]
    fn switching_restarts_without_advancing() {
        let s = settings();
        let mut timer = Timer::new(&s);
        let now = Instant::now();
        timer.start(now);
        timer.pause(now + Duration::from_secs(900));
        assert_eq!(timer.remaining(now).as_secs(), 600);
        timer.select_phase(&s, Phase::ShortBreak);
        timer.start(now);
        timer.select_phase(&s, Phase::LongBreak);
        assert_eq!(timer.remaining(now).as_secs(), 900);
        timer.select_phase(&s, Phase::Work);
        assert_eq!(timer.remaining(now).as_secs(), 1500);
        assert_eq!(timer.status(), Status::Ready);
        assert_eq!(timer.completed, 0);
        assert_eq!(timer.index, 0);
        assert_eq!(timer.plan[0].spent, 0);
    }

    #[test]
    fn manual_break_returns_to_scheduled_round_even_with_auto_start() {
        let s = settings();
        let mut timer = Timer::new(&s);
        let now = Instant::now();
        let auto = AutoStart { pomodoros: true, breaks: true };
        for _ in 0..4 {
            timer.skip(&s, auto, now);
        }
        let plan = serde_json::to_string(&timer.plan).unwrap();
        timer.select_phase(&s, Phase::LongBreak);
        timer.start(now);
        assert_eq!(timer.tick(&s, auto, now + s.duration(Phase::LongBreak)), Some(Phase::Work));
        assert_eq!(timer.index, 4);
        assert_eq!(timer.completed, 2);
        assert_eq!(timer.status(), Status::Ready);
        assert_eq!(serde_json::to_string(&timer.plan).unwrap(), plan);
        timer.select_phase(&s, Phase::ShortBreak);
        assert_eq!(timer.skip(&s, auto, now), Phase::LongBreak);
        assert_eq!(timer.completed, 3);
        assert_eq!(timer.index, 5);
        assert_eq!(timer.plan[4].spent, 0);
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
    fn starting_a_waiting_phase_is_fresh() {
        let s = settings();
        let now = Instant::now();
        let mut timer = Timer::new(&s);
        timer.select_phase(&s, Phase::ShortBreak);
        timer.select_phase(&s, Phase::Work);
        assert_eq!(timer.status(), Status::Ready);
        assert!(timer.start(now));
        timer.pause(now);
        assert!(!timer.start(now));
        for mut timer in [Timer::new(&s), Timer::smart(120, Pace::Balanced).unwrap()] {
            timer.start(now);
            timer.skip(&s, AutoStart::default(), now);
            timer.skip(&s, AutoStart::default(), now);
            assert_eq!(timer.phase(), Phase::Work);
            assert_eq!(timer.status(), Status::Ready);
            assert!(timer.start(now));
        }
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
            phases.push(t.advance(&s, AutoStart::default(), now, false));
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
        assert_eq!(
            t.tick(&s, AutoStart::default(), now + Duration::from_secs(60)),
            None
        );
        let done = now + Duration::from_secs(25 * 60);
        assert_eq!(
            t.tick(&s, AutoStart::default(), done),
            Some(Phase::ShortBreak)
        );
        assert_eq!(t.remaining(done), Duration::from_secs(5 * 60));
        assert!(t.is_running());
    }

    #[test]
    fn auto_start_is_independent_for_every_transition() {
        let s = settings();
        for pomodoros in [false, true] {
            for breaks in [false, true] {
                let auto = AutoStart { pomodoros, breaks };
                let mut t = Timer::new(&s);
                let mut now = Instant::now();
                assert!(t.start(now));
                for _ in 0..6 {
                    now += t.total;
                    let phase = t.tick(&s, auto, now).unwrap();
                    let automatic = if phase == Phase::Work {
                        pomodoros
                    } else {
                        breaks
                    };
                    assert_eq!(t.is_running(), automatic);
                    assert_eq!(t.snapshot(now).waiting, !automatic);
                    if !automatic {
                        now += Duration::from_secs(5000);
                        assert_eq!(t.tick(&s, auto, now), None);
                        assert_eq!(t.remaining(now), s.duration(phase));
                        assert!(t.start(now));
                        assert!(t.is_running());
                        assert!(!t.snapshot(now).waiting);
                    }
                }
            }
        }
    }

    #[test]
    fn tick_does_nothing_while_paused() {
        let s = settings();
        let mut t = Timer::new(&s);
        assert_eq!(
            t.tick(
                &s,
                AutoStart::default(),
                Instant::now() + Duration::from_secs(9999)
            ),
            None
        );
    }

    #[test]
    fn clamps_bad_settings() {
        let s = Settings {
            work_minutes: 0,
            short_break_minutes: 999,
            long_break_minutes: 0,
            pomodoros_before_long_break: 0,
            ..Settings::default()
        }
        .clamped();
        assert_eq!(s.work_minutes, 1);
        assert_eq!(s.short_break_minutes, 30);
        assert_eq!(s.long_break_minutes, 1);
        assert_eq!(s.pomodoros_before_long_break, 2);

        let legacy = Settings {
            work_minutes: 180,
            short_break_minutes: 60,
            long_break_minutes: 120,
            pomodoros_before_long_break: 12,
            ..Settings::default()
        }
        .clamped();
        assert_eq!(legacy.work_minutes, 60);
        assert_eq!(legacy.short_break_minutes, 30);
        assert_eq!(legacy.long_break_minutes, 60);
        assert_eq!(legacy.pomodoros_before_long_break, 6);
    }

    #[test]
    fn preparation_precedes_the_full_session_only_once() {
        for length in [0, 1, 60] {
            let s = Settings {
                session_minutes: length,
                preparation_minutes: 5,
                ..settings()
            }.clamped();
            let mut timer = Timer::new(&s);
            let now = Instant::now();
            assert_eq!(timer.phase(), Phase::Preparation);
            timer.start(now);
            assert_eq!(timer.tick(&s, AutoStart::default(), now + Duration::from_secs(300)), Some(Phase::Work));
            if length == 0 {
                while timer.cycle == 1 {
                    timer.skip(&s, AutoStart::default(), now);
                }
                assert_eq!(timer.phase(), Phase::Work);
                assert!(timer.plan.iter().all(|segment| segment.phase != Phase::Preparation));
            } else {
                assert!(timer.plan[timer.index..].iter().map(|segment| segment.seconds).sum::<u64>() <= u64::from(length) * 60);
            }
        }
    }

    #[test]
    fn plans_whole_phases_with_one_preparation() {
        for length in 1..=1440 {
            let s = Settings {
                session_minutes: length,
                preparation_minutes: 10,
                ..settings()
            }
            .clamped();
            let timer = Timer::new(&s);
            let used = timer.plan.iter().map(|s| s.seconds).sum::<u64>();
            assert!(used <= u64::from(length + 10) * 60);
            assert!(timer.plan.iter().all(|item| item.seconds == s.duration(item.phase).as_secs()));
            assert_eq!(timer.plan.last().unwrap().phase, Phase::Work);
            assert_eq!(
                timer
                    .plan
                    .iter()
                    .filter(|s| s.phase == Phase::Preparation)
                    .count(),
                1
            );
            assert!(timer.plan.iter().all(|s| s.seconds > 0));
        }
    }

    #[test]
    fn skipped_work_keeps_the_schedule_and_records_only_time_spent() {
        let s = Settings {
            session_minutes: 180,
            pomodoros_before_long_break: 2,
            ..settings()
        };
        let mut timer = Timer::new(&s);
        let now = Instant::now();
        timer.start(now);
        timer.skip(&s, AutoStart::default(), now + Duration::from_secs(8));
        assert_eq!(timer.plan[0].spent, 8);
        assert!(timer.plan[0].skipped);
        assert_eq!(timer.completed, 1);
        assert_eq!(timer.plan[3].phase, Phase::LongBreak);
        assert_eq!(timer.plan[5].phase, Phase::ShortBreak);
    }

    #[test]
    fn preparation_is_selectable_only_until_finished_or_skipped() {
        let s = Settings { preparation_minutes: 5, ..settings() };
        let now = Instant::now();
        for skip in [false, true] {
            let mut timer = Timer::new(&s);
            for phase in [Phase::ShortBreak, Phase::LongBreak, Phase::Work] {
                timer.select_phase(&s, phase);
                assert_eq!(timer.phase(), phase);
                timer.select_phase(&s, Phase::Preparation);
                assert_eq!(timer.phase(), Phase::Preparation);
                assert_eq!(timer.remaining(now).as_secs(), 300);
            }
            timer.start(now);
            if skip {
                timer.skip(&s, AutoStart::default(), now);
            } else {
                timer.tick(&s, AutoStart::default(), now + Duration::from_secs(300));
            }
            timer.select_phase(&s, Phase::Preparation);
            assert_eq!(timer.phase(), Phase::Work);
            timer.reset(&s);
            assert_eq!(timer.phase(), Phase::Preparation);
        }
    }

    #[test]
    fn saved_timing_restarts_at_preparation_and_waits_for_start() {
        let old = settings();
        let mut timer = Timer::new(&old);
        let now = Instant::now();
        timer.start(now);
        timer.tick(&old, AutoStart::default(), now + Duration::from_secs(1500));
        assert_eq!(timer.completed, 1);
        let next = Settings { preparation_minutes: 5, session_minutes: 60, ..old.clone() };
        timer.apply_settings(&old, &next);
        assert_eq!(timer.status(), Status::Idle);
        assert_eq!(timer.index, 0);
        assert_eq!(timer.completed, 0);
        assert_eq!(timer.phase(), Phase::Preparation);
        assert_eq!(timer.remaining(now), Duration::from_secs(300));
        assert_eq!(timer.plan[1].phase, Phase::Work);
        assert_eq!(timer.budget, 65 * 60);
    }

    #[test]
    fn only_changed_timing_discards_progress() {
        let old = settings();
        let mut timer = Timer::new(&old);
        let now = Instant::now();
        timer.start(now);
        let later = now + Duration::from_secs(30);
        timer.apply_settings(&old, &old);
        assert!(timer.is_running());
        assert_eq!(timer.remaining(later).as_secs(), 1470);
        timer.pause(later);
        timer.apply_settings(&old, &old);
        assert_eq!(timer.status(), Status::Paused);
        assert_eq!(timer.remaining(later).as_secs(), 1470);
        let next = Settings { short_break_minutes: 10, ..old.clone() };
        timer.apply_settings(&old, &next);
        assert_eq!(timer.status(), Status::Idle);
        assert_eq!(timer.phase(), Phase::Work);
        assert_eq!(timer.remaining(later).as_secs(), 1500);
        assert_eq!(timer.plan[1].seconds, 600);
    }

    #[test]
    fn excludes_breaks_without_room_for_the_next_pomodoro() {
        for (length, expected) in [(60, 1), (62, 3), (107, 3), (108, 5)] {
            let s = Settings {
                session_minutes: length,
                work_minutes: 16,
                short_break_minutes: 30,
                long_break_minutes: 30,
                pomodoros_before_long_break: 2,
                ..settings()
            };
            let timer = Timer::new(&s);
            assert_eq!(timer.plan.len(), expected);
            assert_eq!(timer.plan.last().unwrap().seconds, 16 * 60);
            if expected == 5 {
                assert_eq!(timer.plan[3].phase, Phase::LongBreak);
            }
        }
    }

    #[test]
    fn smart_plans_are_bounded_and_end_with_focus() {
        for pace in [Pace::Gentle, Pace::Balanced, Pace::Intensive] {
            for minutes in 1..=1440 {
                let timer = Timer::smart(minutes, pace).unwrap();
                assert_eq!(timer.phase(), Phase::Work);
                assert_eq!(timer.plan.last().unwrap().phase, Phase::Work);
                assert!(timer.plan.iter().all(|item| (60..=3660).contains(&item.seconds)));
                assert!(timer.plan.iter().map(|item| item.seconds).sum::<u64>() <= u64::from(minutes) * 60);
                if minutes > 60 {
                    assert!(timer.plan.len() >= 3);
                }
            }
        }
        assert!(Timer::smart(0, Pace::Balanced).is_err());
        assert!(Timer::smart(1441, Pace::Balanced).is_err());
    }

    #[test]
    fn smart_gives_spare_minutes_to_the_first_pomodoros() {
        let timer = Timer::smart(120, Pace::Balanced).unwrap();
        let focus: Vec<u64> = timer.plan.iter().filter(|item| item.phase == Phase::Work)
            .map(|item| item.seconds / 60).collect();
        assert_eq!(focus, [27, 26, 26, 26]);
        assert_eq!(timer.total.as_secs(), 27 * 60);
        assert_eq!(timer.remaining, timer.total);
        let mut inexact = 0;
        for pace in [Pace::Gentle, Pace::Balanced, Pace::Intensive] {
            for minutes in 1..=1440 {
                let timer = Timer::smart(minutes, pace).unwrap();
                let planned: u64 = timer.plan.iter().map(|item| item.seconds).sum();
                if planned != u64::from(minutes) * 60 {
                    inexact += 1;
                }
            }
        }
        assert_eq!(inexact, 23);
        let awkward = Timer::smart(40, Pace::Balanced).unwrap();
        assert_eq!(awkward.plan.len(), 1);
        assert_eq!(awkward.total.as_secs(), 30 * 60);
    }

    #[test]
    fn smart_starts_only_breaks_automatically_and_stays_inside_the_plan() {
        let mut timer = Timer::smart(120, Pace::Balanced).unwrap();
        let now = Instant::now();
        let s = settings();
        let auto = AutoStart { pomodoros: false, breaks: false };
        timer.start(now);
        timer.select_phase(&s, Phase::LongBreak);
        assert_eq!(timer.phase(), Phase::Work);
        timer.tick(&s, auto, now + timer.total);
        assert_eq!(timer.phase(), Phase::ShortBreak);
        assert!(timer.is_running());
        let auto = AutoStart { pomodoros: true, breaks: false };
        timer.tick(&s, auto, now + timer.total + Duration::from_secs(3600));
        assert_eq!(timer.phase(), Phase::Work);
        assert_eq!(timer.status(), Status::Ready);
        while timer.status() != Status::Complete {
            timer.skip(&s, auto, now);
            if timer.status() != Status::Complete {
                assert_eq!(timer.is_running(), timer.phase() != Phase::Work);
            }
        }
        assert_eq!(timer.status(), Status::Complete);
        assert_eq!(timer.completed, 1);
    }

    #[test]
    fn final_phase_stops_even_with_auto_start() {
        let s = Settings {
            session_minutes: 1,
            ..settings()
        };
        let mut timer = Timer::new(&s);
        let now = Instant::now();
        timer.start(now);
        timer.tick(
            &s,
            AutoStart {
                pomodoros: true,
                breaks: true,
            },
            now + Duration::from_secs(60),
        );
        assert_eq!(timer.status, Status::Complete);
        assert_eq!(timer.completed, 1);
        assert!(!timer.start(now));
    }
}
