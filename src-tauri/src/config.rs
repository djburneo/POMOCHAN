use crate::timer::{Phase, Settings};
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
    pub work: ImageRef,
    pub short_break: ImageRef,
    pub long_break: ImageRef,
}

impl Default for Images {
    fn default() -> Self {
        Self {
            work: ImageRef::Builtin("tomato".into()),
            short_break: ImageRef::Builtin("onigiri".into()),
            long_break: ImageRef::Builtin("sleepy-cat".into()),
        }
    }
}

impl Images {
    pub fn get(&self, phase: Phase) -> &ImageRef {
        match phase {
            Phase::Work => &self.work,
            Phase::ShortBreak => &self.short_break,
            Phase::LongBreak => &self.long_break,
        }
    }

    pub fn set(&mut self, phase: Phase, image: ImageRef) -> ImageRef {
        let slot = match phase {
            Phase::Work => &mut self.work,
            Phase::ShortBreak => &mut self.short_break,
            Phase::LongBreak => &mut self.long_break,
        };
        std::mem::replace(slot, image)
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub settings: Settings,
    pub images: Images,
}

pub fn load(path: &Path) -> Config {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Config>(&text).ok())
        .map(|mut config| {
            config.settings = config.settings.clamped();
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
    fn missing_file_gives_defaults() {
        let config = load(Path::new("this/file/does/not/exist.json"));
        assert_eq!(config, Config::default());
    }

    #[test]
    fn round_trips_through_json() {
        let mut config = Config::default();
        config.settings.work_minutes = 50;
        config
            .images
            .set(Phase::LongBreak, ImageRef::Custom("C:/x/cat.gif".into()));
        let text = serde_json::to_string(&config).unwrap();
        let back: Config = serde_json::from_str(&text).unwrap();
        assert_eq!(back, config);
    }

    #[test]
    fn partial_json_fills_missing_fields() {
        let back: Config = serde_json::from_str(r#"{"settings":{"workMinutes":40}}"#).unwrap();
        assert_eq!(back.settings.work_minutes, 40);
        assert_eq!(back.settings.short_break_minutes, 5);
        assert_eq!(back.images, Images::default());
    }
}
