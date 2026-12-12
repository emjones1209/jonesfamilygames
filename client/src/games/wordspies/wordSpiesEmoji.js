// The emoji a clue giver can pick from in emoji games (they can also type any
// other emoji from their own keyboard). Grouped so they're quick to find.
const group = (name, icon, list) => ({ name, icon, emoji: list.trim().split(/\s+/u) });

export const EMOJI_GROUPS = [
  group('Faces', '😀', `
    😀 😂 😍 😎 🤔 😴 😱 😭 😡 🤢 🥶 🥵 🤯 🥳 😇 😈 🤡 👻 💀 👽 🤖 💩 🙈 🤫`),
  group('People', '🧑', `
    👶 🧒 🧑 👵 👴 👮 👷 💂 🕵️ 🧑‍⚕️ 🧑‍🍳 🧑‍🌾 🧑‍🏫 🧑‍🚒 🧑‍🚀 🧑‍🎤 👑 🤴 👸 🧙 🧚 🧛 🧜 🦸
    💃 🏃 🏊 🚴 🧘 👋 👍 👎 👏 🙏 💪 👀 👂 👃 👄 🦷 🦴 🧠 ❤️ 💔`),
  group('Animals', '🐶', `
    🐶 🐱 🐭 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦆 🦅 🦉 🦇 🐺 🐴 🦄
    🐝 🐛 🦋 🐌 🐞 🐜 🕷️ 🐢 🐍 🦎 🦖 🐙 🦑 🦀 🐠 🐬 🐳 🦈 🐊 🦒 🐘 🐫 🦔 🐾`),
  group('Nature', '🌳', `
    🌳 🌲 🌴 🌵 🌷 🌹 🌻 🍁 🍂 🍄 🌾 🪨 🌍 🌙 ⭐ ☀️ ☁️ 🌧️ ⛈️ ❄️ ☃️ 🌈 ⚡ 🔥
    💧 🌊 🌋 🏔️ 🏝️ 🌪️ 🌫️ 🌑 🪐 ☄️`),
  group('Food', '🍎', `
    🍎 🍌 🍇 🍓 🍒 🍑 🍍 🥥 🥑 🥕 🌽 🥔 🧅 🌶️ 🥦 🍞 🧀 🥚 🥓 🍔 🍟 🍕 🌭 🌮
    🍝 🍜 🍣 🍦 🍩 🍪 🎂 🍰 🍫 🍬 🍭 🍯 🥛 ☕ 🍵 🧃 🍷 🍺 🧂`),
  group('Things', '💡', `
    ⌚ 📱 💻 📷 📺 📻 ⏰ 🔦 💡 🕯️ 🔋 🔌 💰 💎 🔑 🗝️ 🔒 🔨 🪓 🔧 🪛 ⚙️ 🧲 💣
    🔪 🗡️ 🛡️ 🏹 🧪 🔭 🔬 💊 🩹 🧹 🧺 🧻 🪣 🧼 🛁 🚽 🛏️ 🪑 🚪 🪞 🎁 🎈 🎀 📦
    ✉️ 📚 📖 ✏️ ✂️ 📌 📎 🧸 🪁 🎨 🧵 👓 🎩 🧢 👑 💍 👗 👕 👖 🧦 👟 👢 🧤 🧣 🎒 ☂️`),
  group('Fun', '⚽', `
    ⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 ⛳ 🎣 🥊 ⛸️ 🎿 🛷 🏆 🥇 🎯 🎲 🧩 🃏 ♟️ 🎮 🎤 🎧
    🎸 🎹 🥁 🎺 🎻 🎬 🎭 🎪 🎉 🎃 🎄 🎆`),
  group('Places', '🚗', `
    🚗 🚕 🚌 🚓 🚑 🚒 🚜 🚲 🛴 🏍️ 🚂 🚇 ✈️ 🚁 🚀 🛸 ⛵ 🚢 ⚓ ⛽ 🚦 🗺️ 🧭 🏠
    🏰 🏯 🏟️ 🏥 🏦 🏫 ⛪ 🗽 🗼 🎡 🎢 ⛺ 🏕️ 🏖️ 🏜️ 🌉 🏙️`),
  group('Symbols', '❓', `
    ❓ ❗ ❌ ✅ ⛔ 🚫 ⚠️ ♻️ 💯 💤 💥 💫 💨 💦 🎵 💬 💭 ➕ ➖ ✖️ ➗ 🔄 ⬆️ ⬇️
    ⬅️ ➡️ ↩️ 🔝 🆕 🆒 🆘 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟤 ⏳ ⌛ 💲 ♠️ ♥️ ♦️ ♣️`),
];
