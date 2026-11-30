// The film's bespoke heroes, merged over the demo-film kit's library as @film/local.
// IntroHero and UseCasesHero open the film, ArchHero draws the hybrid architecture, VisionHero closes it (the devices,
// then the ideal architecture).
import { ArchHero } from './ArchHero.tsx';
import { IntroHero } from './IntroHero.tsx';
import { UseCasesHero } from './UseCasesHero.tsx';
import { VisionHero } from './VisionHero.tsx';

export const components = { IntroHero, UseCasesHero, ArchHero, VisionHero };
