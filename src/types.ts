export type Pos = 'GK' | 'DF' | 'MF' | 'FW';
export type Pt = { x: number; y: number };

export interface Player {
  id: string;
  number: string;
  name: string;
  pos: Pos;
  /** other positions this player can cover */
  altPos?: Pos[];
  /** injured / unavailable: skipped by auto-fill and flagged in pickers */
  out?: boolean;
  /** short reason shown next to the flag, e.g. "햄스트링" */
  note?: string;
  birthYear?: number;
}

export type DrawKind = 'run' | 'pass' | 'zone';

/** Annotation on a frame. For `zone`, `a` is the centre and `b` a point on its edge. */
export interface Drawing {
  id: string;
  kind: DrawKind;
  a: Pt;
  b: Pt;
}

export interface Frame {
  id: string;
  note: string;
  drawings: Drawing[];
  /**
   * Curved movement: token id (or `ball`) -> the point the path from the previous
   * frame passes through halfway. Missing = straight line.
   */
  via: Record<string, Pt>;
  /** token id -> player id: substitutions made at this frame, kept until changed again */
  subs: Record<string, string | null>;
  /** token id (or `ball`) -> [start, end] of the move into this frame, as fractions 0..1 */
  timing: Record<string, [number, number]>;
  /** token id of the player holding the ball in this frame */
  holder: string | null;
  /** token id -> normalized (0..1) pitch position */
  positions: Record<string, Pt>;
  ball: Pt;
}

export interface UsTeam {
  name: string;
  color: string;
  formation: string;
  /** token id (u0..u10) -> roster player id */
  assign: Record<string, string | null>;
}

export interface OppTeam {
  name: string;
  color: string;
  formation: string;
  /** token id (o0..o10) -> free-form label */
  labels: Record<string, { number: string; name: string }>;
}

export interface Tactic {
  id: string;
  name: string;
  updatedAt: number;
  /** visible to everyone (no login needed) once synced to the server */
  isPublic?: boolean;
  /** the match this line-up is for */
  matchId?: string;
  us: UsTeam;
  opp: OppTeam | null;
  frames: Frame[];
}

export type TokenSide = 'us' | 'opp';

/** Everything needed to draw one player marker, independent of SVG/canvas. */
export interface SceneToken {
  id: string;
  side: TokenSide;
  x: number;
  y: number;
  number: string;
  name: string;
  color: string;
  role: string;
  empty: boolean;
  /** has the ball (ring is drawn around the marker) */
  holder: boolean;
}

export interface SceneDrawing extends Drawing {
  alpha: number;
}

export interface SceneTrail {
  /** token id or `ball` */
  id: string;
  from: Pt;
  to: Pt;
  /** halfway point of a curved path; undefined = straight */
  via?: Pt;
  color: string;
}

export interface Scene {
  tokens: SceneToken[];
  ball: Pt | null;
  trails: SceneTrail[];
  drawings: SceneDrawing[];
}

export type Attend = 'yes' | 'no' | 'maybe';

export type EventKind = 'match' | 'social' | 'practice' | 'other';
export type EventStatus = 'scheduled' | 'finished' | 'cancelled';

export interface QuarterScore {
  us: number;
  opp: number;
}

/** A calendar entry: a match, a social event, practice... */
export interface Match {
  id: string;
  kind: EventKind;
  title: string;
  opponent: string;
  /** ISO timestamp */
  kickoff: string;
  venue: string;
  notes: string;
  /** shared tactic holding the line-up for this match */
  tacticId: string | null;
  status: EventStatus;
  ourScore: number | null;
  oppScore: number | null;
  quarters: QuarterScore[];
  potmPlayerId: string | null;
  /** ISO timestamp; voting closes then (defaults to kick-off) */
  voteDeadline: string | null;
}

export interface MatchStat {
  matchId: string;
  playerId: string;
  goals: number;
}

export type Role = 'admin' | 'player';

export interface Member {
  userId: string;
  role: Role;
  playerId: string | null;
  nickname: string;
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  commentCount: number;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface TacticComment {
  id: string;
  tacticId: string;
  playerId: string | null;
  author: string;
  kind: 'comment' | 'ack';
  body: string;
  createdAt: string;
}

/** 감독 전용 비밀 능력치 (1~10). 서버에서 관리자만 읽을 수 있어요. */
export const RATING_KEYS = ['shooting', 'passing', 'dribbling', 'defending', 'pace', 'stamina', 'physical', 'keeper'] as const;
export type RatingKey = (typeof RATING_KEYS)[number];
export type Rating = Record<RatingKey, number> & { memo?: string };

/** One player on the public squad pages: nothing beyond name, number, position, goals and the picture/signature. */
export interface PublicPlayer {
  number: string;
  name: string;
  pos: 'GK' | 'DF' | 'MF' | 'FW';
  /** goals this season */
  goals: number;
  /** the matches this season in which the player scored, newest first */
  log: { kickoff: string; opponent: string; ourScore: number; oppScore: number; goals: number }[];
  /** picture and signature, as public addresses; null until the club adds them */
  photo: { big: string; small: string } | null;
  signature: string | null;
}

/** What anyone may see without logging in (served by the public_overview() database function). */
export interface PublicOverview {
  enabled: boolean;
  name: string;
  record?: { year: number; games: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number };
  results?: { kickoff: string; opponent: string; venue: string | null; ourScore: number; oppScore: number }[];
  upcoming?: { kickoff: string; opponent: string; venue: string | null }[];
  /** the club's own introduction text */
  intro?: string;
  /** season top scorers; only present when the admin switched player names on */
  scorers?: { name: string; number: string; goals: number }[];
  /** the squad; only present when the admin switched the public squad on */
  squad?: PublicPlayer[];
  /** the club's channels; the Instagram post codes are the admin's hand-picked fallback list */
  social?: { instagram: { handle: string; posts: string[] }; youtube: { handle: string } };
}
