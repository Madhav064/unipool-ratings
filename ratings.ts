import { supabase } from '@/config/supabase';

export type Rating = {
  id: string;
  rideId: string;
  raterId: string;
  ratedId: string;
  stars: number;
  remark: string | null;
  createdAt: string;
  // Joined fields
  raterName?: string;
  raterAvatar?: string;
  rideFrom?: string;
  rideTo?: string;
};

export type RatingStats = {
  average: number;
  count: number;
};

/**
 * Submit a rating for a co-rider after a completed ride.
 */
export const submitRating = async (
  rideId: string,
  raterId: string,
  ratedId: string,
  stars: number,
  remark?: string
) => {
  const { error } = await supabase
    .from('ratings')
    .insert({
      ride_id: rideId,
      rater_id: raterId,
      rated_id: ratedId,
      stars,
      remark: remark || null,
    });

  if (error) {
    if (error.code === '23505') {
      throw new Error('You have already rated this person for this ride.');
    }
    throw error;
  }
};

/**
 * Fetch all ratings received by a user, joined with rater info.
 */
export const fetchUserRatings = async (userId: string): Promise<Rating[]> => {
  const { data, error } = await supabase
    .from('ratings')
    .select('*, users!rater_id(display_name, avatar_url), rides!ride_id(from_location, to_location)')
    .eq('rated_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching ratings:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    rideId: row.ride_id,
    raterId: row.rater_id,
    ratedId: row.rated_id,
    stars: row.stars,
    remark: row.remark,
    createdAt: row.created_at,
    raterName: row.users?.display_name || 'Unknown',
    raterAvatar: row.users?.avatar_url || null,
    rideFrom: row.rides?.from_location?.split(',')[0] || '',
    rideTo: row.rides?.to_location?.split(',')[0] || '',
  }));
};

/**
 * Get average rating and count for a user.
 */
export const fetchUserAverageRating = async (userId: string): Promise<RatingStats> => {
  const { data, error } = await supabase
    .from('ratings')
    .select('stars')
    .eq('rated_id', userId);

  if (error || !data || data.length === 0) {
    return { average: 0, count: 0 };
  }

  const total = data.reduce((sum: number, r: any) => sum + r.stars, 0);
  return {
    average: parseFloat((total / data.length).toFixed(2)),
    count: data.length,
  };
};

/**
 * Fetch the latest completed ride that the user hasn't rated or dismissed yet.
 * Returns the ride + co-rider info for the rating popup on the Upcoming tab.
 */
export const fetchLatestUnratedRide = async (userId: string) => {
  // 1. Get all past rides the user was part of
  const { data: rides } = await supabase
    .from('rides')
    .select('id, host_uid, passengers, from_location, to_location, ride_date, ride_time')
    .or(`host_uid.eq.${userId},passengers.cs.{${userId}}`);

  if (!rides || rides.length === 0) return null;

  const now = Date.now();
  const pastRides = rides
    .filter((r: any) => new Date(`${r.ride_date}T${r.ride_time}`).getTime() < now)
    .sort((a: any, b: any) => new Date(`${b.ride_date}T${b.ride_time}`).getTime() - new Date(`${a.ride_date}T${a.ride_time}`).getTime());

  if (pastRides.length === 0) return null;

  // 2. Get already rated ride+ratedUser combos
  const { data: existingRatings } = await supabase
    .from('ratings')
    .select('ride_id, rated_id')
    .eq('rater_id', userId);

  const ratedKeys = new Set((existingRatings || []).map((r: any) => `${r.ride_id}_${r.rated_id}`));

  // 3. Only check the SINGLE most recent past ride
  const latestRide = pastRides[0];

  const coRiders: string[] = [];
  if (latestRide.host_uid !== userId) coRiders.push(latestRide.host_uid);
  const passengers = latestRide.passengers || [];
  for (const p of passengers) {
    if (p !== userId && !coRiders.includes(p)) coRiders.push(p);
  }

  // No co-riders = solo ride, nothing to rate
  if (coRiders.length === 0) return null;

  // Filter out already-rated co-riders
  const unrated = coRiders.filter(uid => !ratedKeys.has(`${latestRide.id}_${uid}`));
  if (unrated.length === 0) return null;

  // 5. Fetch co-rider profiles
  const { data: profiles } = await supabase
    .from('users')
    .select('id, display_name, avatar_url')
    .in('id', unrated);

  return {
    rideId: latestRide.id,
    rideFrom: latestRide.from_location?.split(',')[0] || '',
    rideTo: latestRide.to_location?.split(',')[0] || '',
    coRiders: (profiles || []).map((p: any) => ({
      id: p.id,
      name: p.display_name || 'Unknown',
      avatarUrl: p.avatar_url || null,
    })),
  };
};

/**
 * Fetch co-riders for a specific ride that haven't been rated by the user yet.
 * Used when tapping a past ride to rate it.
 */
export const fetchRideCoRidersToRate = async (rideId: string, userId: string) => {
  const { data: ride } = await supabase
    .from('rides')
    .select('host_uid, passengers, from_location, to_location')
    .eq('id', rideId)
    .single();

  if (!ride) return null;

  const coRiders: string[] = [];
  if (ride.host_uid !== userId) coRiders.push(ride.host_uid);
  const passengers = ride.passengers || [];
  for (const p of passengers) {
    if (p !== userId && !coRiders.includes(p)) coRiders.push(p);
  }

  if (coRiders.length === 0) return null;

  // Check which ones are already rated
  const { data: existingRatings } = await supabase
    .from('ratings')
    .select('rated_id')
    .eq('ride_id', rideId)
    .eq('rater_id', userId);

  const alreadyRated = new Set((existingRatings || []).map((r: any) => r.rated_id));
  const unrated = coRiders.filter(uid => !alreadyRated.has(uid));

  if (unrated.length === 0) return null;

  const { data: profiles } = await supabase
    .from('users')
    .select('id, display_name, avatar_url')
    .in('id', unrated);

  return {
    rideFrom: ride.from_location?.split(',')[0] || '',
    rideTo: ride.to_location?.split(',')[0] || '',
    coRiders: (profiles || []).map((p: any) => ({
      id: p.id,
      name: p.display_name || 'Unknown',
      avatarUrl: p.avatar_url || null,
    })),
  };
};

/**
 * Dismiss the rating popup for a ride (persists in Supabase).
 */
export const dismissRideRating = async (rideId: string, userId: string) => {
  const { error } = await supabase
    .from('rating_dismissals')
    .insert({ ride_id: rideId, user_id: userId });

  // Ignore duplicate dismissals
  if (error && error.code !== '23505') throw error;
};

/**
 * Fetch average rating for a specific user (for display on ride cards).
 */
export const fetchHostRating = async (hostId: string): Promise<number> => {
  const { data } = await supabase
    .from('ratings')
    .select('stars')
    .eq('rated_id', hostId);

  if (!data || data.length === 0) return 0;
  const total = data.reduce((sum: number, r: any) => sum + r.stars, 0);
  return parseFloat((total / data.length).toFixed(1));
};

/**
 * Check if a user has rated ALL co-riders for a specific ride.
 * Returns true if fully rated, false otherwise.
 */
export const checkRideFullyRated = async (rideId: string, userId: string): Promise<boolean> => {
  const { data: ride } = await supabase
    .from('rides')
    .select('host_uid, passengers')
    .eq('id', rideId)
    .single();

  if (!ride) return false;

  const coRiders: string[] = [];
  if (ride.host_uid !== userId) coRiders.push(ride.host_uid);
  const passengers = ride.passengers || [];
  for (const p of passengers) {
    if (p !== userId && !coRiders.includes(p)) coRiders.push(p);
  }

  if (coRiders.length === 0) return true;

  const { data: existingRatings } = await supabase
    .from('ratings')
    .select('rated_id')
    .eq('ride_id', rideId)
    .eq('rater_id', userId);

  const ratedCount = (existingRatings || []).length;
  return ratedCount >= coRiders.length;
};
