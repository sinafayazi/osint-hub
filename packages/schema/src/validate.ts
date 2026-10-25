import { loadTools, loadRecipes, loadChannels } from "./load";

try {
  const tools = loadTools();
  const recipes = loadRecipes(tools);
  const channels = loadChannels();
  const byCat = Object.groupBy(tools, (t) => t.category);
  console.log(`OK: ${tools.length} tools, ${recipes.length} recipes, ${channels.length} channels`);
  for (const [c, list] of Object.entries(byCat)) console.log(`  ${c.padEnd(14)} ${list!.length}`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
