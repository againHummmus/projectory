// Brand logos from Simple Icons (one-color SVGs, bundled). Import only what is listed: each one is about 1 KB.
// Check the title before adding a slug, some belong to someone else: "sharp" is the image library and not C#,
// "element" is the messenger and not Element Plus.
// Dense on purpose: one icon per line would be ~200 lines.
// prettier-ignore
import {
  siAirtable, siAlgolia, siAndroidstudio, siAngular, siAnthropic, siAntdesign, siApollographql, siAppstore, siAppwrite,
  siAsana, siAstro, siBetterauth, siBitbucket, siBlender, siBun, siChakraui, siClaude, siClerk, siClickup, siCloudflare,
  siConfluence, siContentful, siConvex, siCplusplus, siCursor, siDaisyui, siDart, siDeno, siDigitalocean, siDiscord,
  siDjango, siDocker, siDotnet, siDrizzle, siElectron, siExpo, siExpress, siFastapi, siFastify, siFigma, siFirebase,
  siFlask, siFlutter, siFlydotio, siGatsby, siGhost, siGitbook, siGithub, siGitlab, siGo, siGodotengine,
  siGoogleanalytics, siGooglecloud, siGoogledocs, siGoogledrive, siGoogleplay, siGooglesheets, siGraphql, siGreensock,
  siHeadlessui, siHeroui, siHetzner, siHono, siHotjar, siInsomnia, siIntellijidea, siJavascript, siJira, siKotlin,
  siLaravel, siLinear, siLottiefiles, siMantine, siMiro, siMixpanel, siMobx, siModelcontextprotocol, siMongodb,
  siMongoose, siMui, siMysql, siNeon, siNestjs, siNetlify, siNextdotjs, siNodedotjs, siNotion, siNpm, siNuxt, siNx,
  siObsidian, siPaypal, siPhp, siPinia, siPlanetscale, siPnpm, siPocketbase, siPosthog, siPostgresql, siPostman,
  siPreact, siPrimereact, siPrimevue, siPrisma, siPython, siRadixui, siRailway, siReact, siReactquery, siReactrouter,
  siRedis, siRedux, siRemix, siRender, siResend, siRider, siRuby, siRubyonrails, siRust, siSanity, siSass, siSentry,
  siShadcnui, siShopify, siSketch, siSolid, siSpring, siSqlite, siStorybook, siStrapi, siStripe, siStyledcomponents,
  siSublimetext, siSupabase, siSvelte, siSwift, siSwr, siTailwindcss, siTanstack, siTauri, siTelegram, siThreedotjs,
  siTrello, siTrpc, siTurborepo, siTypescript, siUnity, siUnocss, siUnrealengine, siUpstash, siVanillaextract, siVercel,
  siVite, siVscodium, siVuedotjs, siVuetify, siWebflow, siWebstorm, siWindsurf, siWordpress, siXcode, siXstate, siYarn,
  siZedindustries,
  siAndroid, siApachemaven, siApple, siAseprite, siBevy, siC, siCapacitor, siCelery, siClaudecode, siCmake, siConstruct3,
  siDirectus, siDocusaurus, siEleventy, siElixir, siGamemaker, siGit, siGithubactions, siGithubcopilot, siGitlfs,
  siGooglechrome, siGradle, siHelm, siHugo, siIonic, siJekyll, siJupyter, siKrita, siKubernetes, siLangchain, siLerna,
  siLogseq, siNumpy, siOpenjdk, siPandas, siPayloadcms, siPhoenixframework, siPoetry, siPypi, siPytorch, siQwik,
  siRaycast, siRenpy, siRive, siRoblox, siScikitlearn, siSpringboot, siSqlalchemy, siStreamlit, siSymfony, siTensorflow,
  siTerraform, siUv, siVitepress, siZig,
  type SimpleIcon,
} from 'simple-icons';
import { technologyKey } from '../../../shared/technologies';

export type Brand = Pick<SimpleIcon, 'title' | 'path'>;

/** Names as they appear in stack tags, services and tools. Icons are also found by their own title. */
const ALIASES: [icon: Brand, ...names: string[]][] = [
  [siTailwindcss, 'Tailwind', 'NativeWind'],
  [siReact, 'React Native', 'React Navigation'],
  [siExpo, 'Expo Router', 'Expo EAS'],
  [siVuedotjs, 'Vue'],
  [siSvelte, 'SvelteKit'],
  [siSolid, 'SolidJS', 'SolidStart'],
  [siShadcnui, 'shadcn/ui'],
  [siMongoose, 'Mongoose'],
  [siReactquery, 'TanStack Query'],
  [siTanstack, 'TanStack Router', 'TanStack Start'],
  [siApollographql, 'Apollo'],
  [siGreensock, 'GSAP'],
  [siThreedotjs, 'React Three Fiber'],
  [siLottiefiles, 'Lottie'],
  [siAnthropic, 'Anthropic SDK'],
  [siVercel, 'AI SDK'],
  [siModelcontextprotocol, 'MCP SDK', 'MCP'],
  [siDjango, 'Django'],
  [siGodotengine, 'Godot'],
  [siUnrealengine, 'Unreal', 'Unreal Engine'],
  [siUnity, 'Unity Hub'],
  [siAppstore, 'App Store Connect'],
  [siGoogleplay, 'Google Play Console'],
  [siFlydotio, 'Fly'],
  [siPostgresql, 'Postgres'],
  [siZedindustries, 'Zed'],
  [siIntellijidea, 'IntelliJ', 'IntelliJ IDEA'],
  [siClaude, 'Claude Desktop'],
  [siApachemaven, 'Maven'],
  [siApple, 'iOS / macOS'],
  [siGooglechrome, 'Chrome extension'],
  [siOpenjdk, 'Java'],
  [siPhoenixframework, 'Phoenix'],
  [siPypi, 'pip'],
  [siRaycast, 'Raycast extension'],
  [siSpringboot, 'Spring Boot'],
  [siWordpress, 'WordPress theme', 'WordPress plugin'],
  [siGhost, 'Ghost theme'],
  [siSanity, 'Sanity Studio'],
  [siFigma, 'Figma plugin', 'Figma file'],
  [siObsidian, 'Obsidian plugin', 'Obsidian vault'],
  [siDotnet, '.NET MAUI', 'WPF', 'WinForms'],
  [siKotlin, 'Kotlin Multiplatform'],
  [siDocker, 'Docker Compose'],
  [siGitlab, 'GitLab CI'],
  [siPnpm, 'pnpm workspaces'],
  [siRubyonrails, 'Rails'],
];

// Dense on purpose, like the import above.
// prettier-ignore
const ICONS: Brand[] = [
  siAirtable, siAlgolia, siAndroidstudio, siAngular, siAnthropic, siAntdesign, siAppwrite, siAsana, siAstro, siBetterauth,
  siBitbucket, siBlender, siBun, siChakraui, siClaude, siClerk, siClickup, siCloudflare, siConfluence, siContentful,
  siConvex, siCplusplus, siCursor, siDaisyui, siDart, siDeno, siDigitalocean, siDiscord, siDocker, siDotnet, siDrizzle,
  siElectron, siExpo, siExpress, siFastapi, siFastify, siFigma, siFirebase, siFlask, siFlutter, siFlydotio, siGatsby,
  siGhost, siGitbook, siGithub, siGitlab, siGo, siGoogleanalytics, siGooglecloud, siGoogledocs, siGoogledrive,
  siGoogleplay, siGooglesheets, siGraphql, siHeadlessui, siHeroui, siHetzner, siHono, siHotjar, siInsomnia, siJavascript,
  siJira, siKotlin, siLaravel, siLinear, siMantine, siMiro, siMixpanel, siMobx, siMongodb, siMui, siMysql, siNeon,
  siNestjs, siNetlify, siNextdotjs, siNodedotjs, siNotion, siNpm, siNuxt, siNx, siObsidian, siPaypal, siPhp, siPinia,
  siPlanetscale, siPnpm, siPocketbase, siPosthog, siPostman, siPreact, siPrimereact, siPrimevue, siPrisma, siPython,
  siRadixui, siRailway, siReact, siReactrouter, siRedis, siRedux, siRemix, siRender, siResend, siRider, siRuby,
  siRubyonrails, siRust, siSanity, siSass, siSentry, siShopify, siSketch, siSqlite, siStorybook, siStrapi, siStripe,
  siStyledcomponents, siSublimetext, siSupabase, siSwift, siSwr, siTauri, siTelegram, siTrello, siTrpc, siTurborepo,
  siTypescript, siUnocss, siUpstash, siVanillaextract, siVercel, siVite, siVscodium, siVuetify, siWebflow, siWebstorm,
  siWindsurf, siWordpress, siXcode, siXstate, siYarn, siSpring,
  siAndroid, siApachemaven, siApple, siAseprite, siBevy, siC, siCapacitor, siCelery, siClaudecode, siCmake, siConstruct3,
  siDirectus, siDocusaurus, siEleventy, siElixir, siGamemaker, siGit, siGithubactions, siGithubcopilot, siGitlfs,
  siGooglechrome, siGradle, siHelm, siHugo, siIonic, siJekyll, siJupyter, siKrita, siKubernetes, siLangchain, siLerna,
  siLogseq, siNumpy, siOpenjdk, siPandas, siPayloadcms, siPhoenixframework, siPoetry, siPypi, siPytorch, siQwik,
  siRaycast, siRenpy, siRive, siRoblox, siScikitlearn, siSpringboot, siSqlalchemy, siStreamlit, siSymfony, siTensorflow,
  siTerraform, siUv, siVitepress, siZig,
];

const BY_KEY = new Map<string, Brand>();
for (const icon of ICONS) BY_KEY.set(technologyKey(icon.title), icon);
for (const [icon, ...names] of ALIASES)
  for (const name of [icon.title, ...names]) BY_KEY.set(technologyKey(name), icon);

/** Exact names only: "Glisk Notion backup" must not get the Notion logo. */
export function findBrand(name: string | null | undefined): Brand | null {
  return name ? (BY_KEY.get(technologyKey(name)) ?? null) : null;
}

export function BrandLogo({ brand, size }: { brand: Brand; size: number }) {
  return (
    <svg className="brand-logo" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d={brand.path} />
    </svg>
  );
}
