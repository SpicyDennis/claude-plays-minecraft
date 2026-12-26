// Block name -> colour. Shared by the bot (map scan) and the timeline page.
(function (root) {
  const wood = { dark_oak: '#4a3018', pale_oak: '#dcd0cc', oak: '#a98a55', spruce: '#73542f', birch: '#c8b77a', jungle: '#a67a53', acacia: '#ab5d35', mangrove: '#763531', cherry: '#e0aea6', bamboo: '#c1ab4f', crimson: '#683349', warped: '#2f6f6d' }
  const leaf = { dark_oak: '#3c6420', pale_oak: '#7b8377', oak: '#4c7f2c', spruce: '#3d5f3d', birch: '#6a8e49', jungle: '#3b8a1c', acacia: '#5f8a26', mangrove: '#4d8527', cherry: '#eab0cf', azalea: '#5f7a30' }
  const dye = { light_blue: '#4ab4da', light_gray: '#9a9a93', white: '#e6eaea', orange: '#ec7a1c', magenta: '#bd49b3', yellow: '#f3c42c', lime: '#74b81d', pink: '#eb8fac', gray: '#43494c', cyan: '#179094', purple: '#7a2caa', blue: '#383da0', brown: '#754a2b', green: '#566f1e', red: '#a32a24', black: '#1b1c21' }
  const rules = [
    [/water|bubble_column|seagrass|kelp/, '#3a66b8'], [/lava/, '#e2661a'], [/powder_snow|snow/, '#f2f7f8'], [/blue_ice/, '#74a8f8'], [/ice/, '#92b9f5'],
    [/torch|lantern|glowstone|shroomlight|campfire|sea_lantern/, '#ffd76a'], [/glass/, '#bfe0e6'],
    [/grass_block/, '#6b9f3f'], [/mycelium/, '#71646a'], [/podzol/, '#5e4220'], [/dirt_path/, '#957c44'], [/farmland/, '#5c3f24'], [/mud/, '#3e3a3d'],
    [/dirt|rooted/, '#86603f'], [/red_sand/, '#bd6720'], [/sand/, '#dbcf9f'], [/gravel/, '#837f7e'], [/clay/, '#a0a6b3'],
    [/diamond/, '#5fdcd3'], [/emerald/, '#2fc95c'], [/gold/, '#f3cf3f'], [/lapis/, '#2a4f9c'], [/redstone/, '#b41c0c'], [/copper/, '#c06c4f'], [/coal/, '#33333a'], [/raw_iron|iron_ore/, '#c5a58f'], [/iron/, '#d9d9d9'],
    [/moss/, '#5a6e2d'], [/cactus/, '#53802c'], [/sugar_cane/, '#93c165'], [/wheat|hay/, '#c9a72b'], [/carrots|potatoes|beetroots/, '#5b8f2a'], [/pumpkin/, '#c67418'], [/melon/, '#6f911f'],
    [/pink_petals/, '#f0b6d3'], [/flower|tulip|poppy|dandelion|orchid|allium|daisy|lily|rose|lilac|peony|petals/, '#cf5a5a'], [/vine|grass|fern|bush|sapling|leaf_litter/, '#5c8c37'],
    [/deepslate/, '#4c4c51'], [/blackstone|basalt/, '#36323b'], [/netherrack|nylium/, '#6f3331'], [/nether_brick/, '#2f171b'], [/soul/, '#4c3a2f'], [/quartz/, '#ebe5dd'], [/end_stone/, '#dde0a3'], [/purpur/, '#aa7daa'], [/obsidian/, '#181024'], [/bedrock/, '#3c3c3c'], [/prismarine/, '#65a197'],
    [/granite/, '#95674f'], [/diorite/, '#bdbdbd'], [/andesite/, '#88898a'], [/calcite/, '#dfe0da'], [/tuff/, '#6c6d66'], [/dripstone/, '#866b5c'], [/amethyst/, '#8662bf'], [/brick/, '#96614f'],
    [/bookshelf|crafting_table|barrel|chest|composter|lectern/, '#97703f'], [/furnace|smoker|stonecutter/, '#6a6a6a'], [/cobblestone/, '#7a7a7a'], [/mushroom/, '#b3483f'], [/stone|gravel/, '#7f7f7f']
  ]
  const palette = ['#000000']
  const idx = new Map()
  const cache = new Map()
  const reg = c => { if (!idx.has(c)) { idx.set(c, palette.length); palette.push(c) } }
  // register in a fixed order, so stored indexes keep their meaning
  rules.forEach(r => reg(r[1])); [wood, leaf, dye].forEach(o => Object.values(o).forEach(reg)); reg('#8c8c8c')
  function hex (name) {
    if (/air$/.test(name)) return palette[0]
    if (/leaves/.test(name)) { for (const k in leaf) if (name.startsWith(k)) return leaf[k]; return leaf.oak }
    if (/wool|concrete|terracotta|carpet|_bed$|banner|stained|candle|shulker/.test(name)) { for (const k in dye) if (name.startsWith(k)) return dye[k]; return '#96614f' }
    if (!/sapling|mushroom|nylium|torch|lantern/.test(name)) for (const k in wood) if (name.startsWith(k) || name.startsWith('stripped_' + k)) return wood[k]
    for (const [re, c] of rules) if (re.test(name)) return c
    return '#8c8c8c'
  }
  function index (name) {
    let i = cache.get(name)
    if (i === undefined) { i = idx.get(hex(name)) || 0; cache.set(name, i) }
    return i
  }
  const api = { palette, index, hex }
  if (typeof module !== 'undefined') module.exports = api; else root.BlockColors = api
})(this)
