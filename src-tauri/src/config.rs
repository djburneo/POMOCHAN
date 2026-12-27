use crate::timer::{AutoStart, Phase, Settings};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum ImageRef {
    Builtin(String),
    Custom(String),
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Images {
    pub preparation: Option<ImageRef>,
    pub work: Option<ImageRef>,
    pub short_break: Option<ImageRef>,
    pub long_break: Option<ImageRef>,
}

impl Default for Images {
    fn default() -> Self {
        Self {
            preparation: None,
            work: Some(ImageRef::Builtin("tomato".into())),
            short_break: Some(ImageRef::Builtin("onigiri".into())),
            long_break: Some(ImageRef::Builtin("sleepy-cat".into())),
        }
    }
}

impl Images {
    pub fn get(&self, phase: Phase) -> &Option<ImageRef> {
        match phase {
            Phase::Work => &self.work,
            Phase::Preparation => &self.preparation,
            Phase::ShortBreak => &self.short_break,
            Phase::LongBreak => &self.long_break,
        }
    }

    pub fn set(&mut self, phase: Phase, image: Option<ImageRef>) -> Option<ImageRef> {
        let slot = match phase {
            Phase::Work => &mut self.work,
            Phase::Preparation => &mut self.preparation,
            Phase::ShortBreak => &mut self.short_break,
            Phase::LongBreak => &mut self.long_break,
        };
        std::mem::replace(slot, image)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub name: String,
    pub settings: Settings,
    pub images: Option<Images>,
    pub auto_start: Option<AutoStart>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Messages {
    #[serde(default = "preparation_message")]
    pub preparation: String,
    pub work: String,
    pub short_break: String,
    pub long_break: String,
}

fn preparation_message() -> String {
    "Let's get ready!".into()
}

impl Messages {
    pub fn get(&self, phase: Phase) -> &str {
        match phase {
            Phase::Preparation => &self.preparation,
            Phase::Work => &self.work,
            Phase::ShortBreak => &self.short_break,
            Phase::LongBreak => &self.long_break,
        }
    }

    pub fn validate(&mut self) -> Result<(), String> {
        for line in [&mut self.preparation, &mut self.work, &mut self.short_break, &mut self.long_break] {
            *line = line.trim().to_owned();
            if line.is_empty() || line.chars().count() > 100 {
                return Err("Use 1 to 100 characters per message".into());
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Character {
    pub path: String,
    pub name: String,
    pub messages: Messages,
}

impl Character {
    pub fn new(path: String, source: &Path) -> Self {
        Self {
            path,
            name: source
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            messages: Messages {
                preparation: preparation_message(),
                work: "Let's focus!".into(),
                short_break: "Time to rest a little!".into(),
                long_break: "Great job! Take a long break!".into(),
            },
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub fullscreen_breaks: bool,
    pub auto_start: AutoStart,
    pub settings: Settings,
    pub images: Images,
    pub presets: Vec<Preset>,
    pub characters: Vec<Character>,
}

const PHASES: [Phase; 4] = [Phase::Preparation, Phase::Work, Phase::ShortBreak, Phase::LongBreak];

impl Config {
    pub fn character(&self, path: &str) -> Option<&Character> {
        self.characters.iter().find(|c| c.path == path)
    }

    fn restore_uploads(&mut self) {
        for phase in PHASES {
            if let Some(ImageRef::Custom(path)) = self.images.get(phase) {
                if self.character(path).is_none() {
                    self.characters
                        .push(Character::new(path.clone(), Path::new(path)));
                }
            }
        }
    }

    pub fn delete_character(&mut self, path: &str) -> Result<(), String> {
        let index = self
            .characters
            .iter()
            .position(|c| c.path == path)
            .ok_or("Character not found")?;
        self.characters.remove(index);
        for preset in &mut self.presets {
            if let Some(images) = &mut preset.images {
                for phase in PHASES {
                    if matches!(images.get(phase), Some(ImageRef::Custom(p)) if p == path) {
                        images.set(phase, None);
                    }
                }
            }
        }
        let defaults = Images::default();
        for phase in PHASES {
            if matches!(self.images.get(phase), Some(ImageRef::Custom(p)) if p == path) {
                self.images.set(phase, defaults.get(phase).clone());
            }
        }
        Ok(())
    }
}

pub fn load(path: &Path) -> Config {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Config>(&text).ok())
        .map(|mut config| {
            config.restore_uploads();
            config.settings.session_minutes = 0;
            config.settings = config.settings.clamped();
            for preset in &mut config.presets {
                preset.settings.session_minutes = 0;
                preset.settings = preset.settings.clone().clamped();
            }
            config
        })
        .unwrap_or_default()
}

pub fn save(path: &Path, config: &Config) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    fs::write(path, text).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shared_upload_survives_switches_and_resets_on_delete() {
        let mut config = Config::default();
        let image = Some(ImageRef::Custom("dog.png".into()));
        config.images.set(Phase::Work, image.clone());
        config.images.set(Phase::LongBreak, image);
        config.restore_uploads();
        config.restore_uploads();
        assert_eq!(config.characters.len(), 1);
        config.characters[0].messages.work = "Fetch!".into();
        config.images.set(Phase::Work, Images::default().work);
        let text = serde_json::to_string(&config).unwrap();
        let mut loaded: Config = serde_json::from_str(&text).unwrap();
        assert_eq!(
            loaded
                .character("dog.png")
                .unwrap()
                .messages
                .get(Phase::Work),
            "Fetch!"
        );
        loaded.delete_character("dog.png").unwrap();
        assert_eq!(loaded, Config::default());
    }

    #[test]
    fn legacy_presets_keep_timing_without_assignments() {
        let preset: Preset = serde_json::from_str(
            r#"{"name":"Old","settings":{"workMinutes":42}}"#,
        ).unwrap();
        assert_eq!(preset.settings.work_minutes, 42);
        assert_eq!(preset.images, None);
        assert_eq!(preset.auto_start, None);
    }

    #[test]
    fn deleting_character_clears_only_matching_preset_slots() {
        let mut config = Config::default();
        let image = Some(ImageRef::Custom("cat.png".into()));
        config.characters.push(Character::new("cat.png".into(), Path::new("cat.png")));
        let images = Images {
            preparation: image.clone(),
            work: image.clone(),
            short_break: Images::default().short_break,
            long_break: image,
        };
        let auto = AutoStart { pomodoros: true, breaks: false };
        config.presets.push(Preset {
            name: "Study".into(),
            settings: config.settings.clone(),
            images: Some(images),
            auto_start: Some(auto),
        });
        let text = serde_json::to_string(&config).unwrap();
        let mut loaded: Config = serde_json::from_str(&text).unwrap();
        loaded.delete_character("cat.png").unwrap();
        let preset = &loaded.presets[0];
        assert_eq!(preset.auto_start, Some(auto));
        let images = preset.images.as_ref().unwrap();
        assert_eq!(images.work, None);
        assert_eq!(images.preparation, None);
        assert_eq!(images.long_break, None);
        assert_eq!(images.short_break, Images::default().short_break);
    }

    #[test]
    fn existing_characters_gain_a_preparation_message() {
        let mut messages: Messages = serde_json::from_str(
            r#"{"work":"Focus","shortBreak":"Rest","longBreak":"Relax"}"#
        ).unwrap();
        assert_eq!(messages.get(Phase::Work), "Focus");
        assert_eq!(messages.get(Phase::Preparation), preparation_message());
        messages.preparation = " ".into();
        assert!(messages.validate().is_err());
    }

    #[test]
    fn validates_character_messages() {
        let mut messages = Character::new("dog.png".into(), Path::new("dog.png")).messages;
        messages.work = " ".into();
        assert!(messages.validate().is_err());
        messages.work = "a".repeat(101);
        assert!(messages.validate().is_err());
        messages.work = "a".repeat(100);
        assert!(messages.validate().is_ok());
    }

    #[test]
    fn missing_file_gives_defaults() {
        let config = load(Path::new("this/file/does/not/exist.json"));
        assert_eq!(config, Config::default());
    }

    #[test]
    fn legacy_config_accepts_new_presets() {
        let mut config: Config =
            serde_json::from_str(r#"{"settings":{"workMinutes":40}}"#).unwrap();
        assert_eq!(config.settings.work_minutes, 40);
        assert!(config.presets.is_empty());
        config.presets.push(Preset {
            name: "Study".into(),
            settings: config.settings.clone(),
            images: Some(config.images.clone()),
            auto_start: Some(config.auto_start),
        });
        let text = serde_json::to_string(&config).unwrap();
        assert_eq!(serde_json::from_str::<Config>(&text).unwrap(), config);
    }

    #[test]
    fn round_trips_through_json() {
        let mut config = Config::default();
        config.settings.work_minutes = 50;
        config.auto_start.pomodoros = true;
        config.auto_start.breaks = false;
        config
            .images
            .set(Phase::LongBreak, Some(ImageRef::Custom("C:/x/cat.gif".into())));
        let text = serde_json::to_string(&config).unwrap();
        let back: Config = serde_json::from_str(&text).unwrap();
        assert_eq!(back, config);
    }

    #[test]
    fn disabled_phases_persist_and_legacy_assignments_load() {
        let mut images: Images = serde_json::from_str(
            r#"{"work":{"kind":"builtin","value":"onigiri"},"shortBreak":null}"#,
        ).unwrap();
        assert_eq!(images.work, Images::default().short_break);
        assert_eq!(images.long_break, Images::default().long_break);
        assert!(images.short_break.is_none());
        images.work = None;
        let text = serde_json::to_string(&images).unwrap();
        assert_eq!(serde_json::from_str::<Images>(&text).unwrap(), images);
    }

    #[test]
    fn partial_json_fills_missing_fields() {
        let back: Config = serde_json::from_str(r#"{"settings":{"workMinutes":40}}"#).unwrap();
        assert_eq!(back.settings.work_minutes, 40);
        assert_eq!(back.settings.short_break_minutes, 5);
        assert_eq!(back.images, Images::default());
        assert!(!back.auto_start.pomodoros);
        assert!(back.auto_start.breaks);
    }
}
