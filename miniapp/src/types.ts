export type Goal = "romance" | "friends" | "networking";
export type Gender = "male" | "female";
export type LookingFor = "male" | "female" | "any";

export interface Photo {
  id: number;
  url: string;
}

export interface Profile {
  id: number;
  username: string | null;
  display_name: string;
  age: number | null;
  city: string | null;
  gender: Gender | null;
  looking_for: LookingFor;
  goals: Goal[];
  interests: string[];
  bio: string;
  iq_level: number | null;
  eq_level: number | null;
  iq_verified: boolean;
  eq_verified: boolean;
  has_location: boolean;
  hide_distance: boolean;
  photos: Photo[];
  profile_complete: boolean;
}

export interface Meta {
  goals: Record<Goal, string>;
  interests: string[];
  genders: Record<Gender, string>;
  looking_for: Record<LookingFor, string>;
  iq_levels: Record<string, string>;
  eq_levels: Record<string, string>;
}

export interface PersonCard {
  id: number;
  display_name: string;
  age: number;
  city: string;
  goals: Goal[];
  interests: string[];
  shared_interests: string[];
  shared_goals: Goal[];
  bio: string;
  iq_level: number;
  eq_level: number;
  iq_verified: boolean;
  eq_verified: boolean;
  distance_km: number | null;
  photo_url: string | null;
}

export interface MatchCard extends PersonCard {
  username: string | null;
  telegram_link: string;
  icebreaker: string;
  matched_at: string;
}

export interface IqQuestion {
  id: number;
  text: string;
  options: string[];
}

export interface EqQuestion {
  id: number;
  text: string;
}

export interface Quiz {
  iq: IqQuestion[];
  eq: EqQuestion[];
  eq_scale: string[];
}

export interface QuizResult {
  level: number;
  label: string;
  score: number;
  max_score: number;
  verified: boolean;
}

export interface DecisionResult {
  matched: boolean;
  match: MatchCard | null;
}

export interface GeoPlace {
  label: string;
  lat: number;
  lon: number;
}
