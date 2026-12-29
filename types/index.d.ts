export interface ResumeData {
  global: Global;
  header: Header;
  home: Home;
  about: About;
  experience: Experience;
  projects: Projects;
  skills: Skills;
  contact: Contact;
  footer: Footer;
  forRole: ForRole;
}

/** The pages made for one job application, /for/<company> (components/ForRole) */
export interface ForRole {
  /** Its heading when the link names no company */
  title: string;
  intro: string;
  /** The intro when the link names no company */
  introGeneral: string;
  noteCaption: string;
  tourText: string;
  listTitle: string;
  endTitle: string;
  provenance: string;
  /** Evidence ids (utils/evidence.ts) shown when a link brings none of its own */
  evidence: string[];
}

export interface Global {
  openToWork: boolean;
  openToWorkText: string;
  location: string;
  /** ISO date of the last meaningful content change; feeds sitemap lastmod and ProfilePage dateModified */
  contentUpdated: string;
  navItems: NavItem[];
}
export interface Header {
  home: {
    href: string;
    label: string;
    ariaLabel: string;
  };
  mobile: {
    icon: string;
  };
}

export interface Home {
  title: string;
  name: string;
  titles: string[];
  tagline: string;
  cta: CtaPair;
  stats: StatItem[];
  /** The projects the home page gives a full screen each, in order */
  film: { slug: string; kicker: string; line: string; facts: string[] }[];
  exploreLabel: string;
  exploreTitle: string;
  explore: ExploreItem[];
}

/** One act of the home page's film: its copy, and the project it shows */
export interface FilmAct {
  slug: string;
  kicker: string;
  line: string;
  facts: string[];
  title: string;
  url?: string;
  image: Project['images'][number];
}

export interface ExploreItem {
  href: string;
  title: string;
  text: string;
  icon: string;
}

export interface StatItem {
  value: number;
  suffix: string;
  label: string;
}

export interface About {
  title: string;
  label: string;
  openToWorkText: string;
  descriptionHeader: string;
  description: string;
  image: {
    url: string;
    size: { width: number; height: number };
  };
  cv: {
    download: string;
  };
  cta: CtaPair;
  highlights: Highlight[];
  recommendations?: Recommendation[];
}

/** A recommendation quoted from LinkedIn */
export interface Recommendation {
  name: string;
  title: string;
  company: string;
  /** ISO date it was written */
  date: string;
  relationship: string;
  /** Paragraphs, verbatim */
  text: string[];
  source: { label: string; url: string };
}

export interface Highlight {
  icon: string;
  title: string;
  sub: string;
}

export interface Experience {
  title: string;
  label: string;
  done: {
    icon: string;
  };
  items: ExperienceItem[];
}

export interface Projects {
  title: string;
  label: string;
  items: Project[];
  ctaText: string;
}

export interface Skills {
  title: string;
  label: string;
  tagline: string;
  marquee: string[];
  categories: SkillCategory[];
  icons: SkillIcon[];
}

export interface SkillCategory {
  title: string;
  icon: string;
  categoryKey: string;
}

export interface SkillIcon {
  name: string;
  class: string;
  level: string;
  category: string;
}

export interface Contact {
  title: string;
  label: string;
  tagline: string;
  contactInfo: {
    title: string;
    description: string;
    items: ContactInfo[];
  };
  send: {
    icon: string;
    text: string;
  };
  sendAgain: {
    icon: string;
    text: string;
  };
  submitting: {
    text: string;
  };
  error: {
    status: string;
    headerText: string;
    bodyText: string;
    icon: string;
  };
  rateLimited: {
    headerText: string;
    bodyText: string;
  };
  success: {
    status: string;
    headerText: string;
    bodyText: string;
    icon: string;
  };
  close: {
    icon: string;
    ariaLabel: string;
  };
}

export interface Footer {
  name: string;
  tagline: string;
  description: string;
  social: Social[];
  home: {
    url: string;
    text: string;
    ariaLabel: string;
  };
  navigateText: string;
  elsewhereText: string;
  connectText: string;
  version: string;
  madeInPrefix: string;
  copyright: string;
  builtWith: {
    pretext: string;
    icon: string;
    posttext: string;
  };
  cta?: {
    pretext: string;
    text: string;
    accent: string;
    url: string;
    /** The button under the line, and the one on the contact page itself, which writes an email */
    action: string;
    emailAction: string;
  };
}

export interface Social {
  name: string;
  url: string;
  class: string;
}

export interface ContactInfo {
  name: string;
  class: string;
  value: string;
  link?: string;
}

export interface Project {
  title: string;
  /** URL segment for /projects/[slug] — unique, lowercase, hyphenated */
  slug: string;
  /** Search and share title of the project's page: "Name: what it is", 35 to 45 characters */
  seoTitle: string;
  /** Its search description, 140 to 160 characters */
  seoDescription: string;
  startDate: string;
  description: string;
  theme: Theme;
  thumbnail: string;
  images: {
    url: string;
    alt?: string;
    size: { width: number; height: number };
    /** A capture of a whole page, top to bottom: shown in a scrolling browser frame */
    fullPage?: boolean;
  }[];
  url: string;
  /** The site allows being shown in a frame, so visitors can use it here (LiveSite) */
  embed?: boolean;
  technologies: Technology[];
}

export interface Theme {
  text: string;
  border: string;
  background: string;
}

export interface Technology {
  class: string;
  name: string;
}

export interface ExperienceItem {
  /** Never changes once published: links made for a job application name roles by it */
  id: string;
  company: string;
  title: string;
  years: string;
  description?: string;
  mainTech: string[];
  icon: string;
  technologies: string[];
}

export interface NavItem {
  href: string;
  label: string;
}

export interface Icon {
  name: string;
  class: string;
  level?: string;
}

export interface CtaPair {
  primary: Cta;
  secondary: Cta;
}

export interface Cta {
  text: string;
  url: string;
  icon?: string;
  ariaLabel: string;
}

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
    gtag?(...args: unknown[]): void;
  }
}
