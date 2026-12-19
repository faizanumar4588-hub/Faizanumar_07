import heroGymInterior from './assets/images/hero_gym_interior_1797691995367.jpg';
import workoutStrength from './assets/images/workout_strength_1797691997049.jpg';
import workoutHiit from './assets/images/workout_hiit_1797691997994.jpg';
import nutritionMeal from './assets/images/nutrition_meal_1797691997294.jpg';
import trainerMale from './assets/images/trainer_portrait_male_1797691997603.jpg';
import trainerFemale from './assets/images/trainer_portrait_female_1797691998573.jpg';

export const ASSETS = {
  heroGymInterior,
  workoutStrength,
  workoutHiit,
  nutritionMeal,
  trainerMale,
  trainerFemale,
};

export function getImageForKey(key: 'strength' | 'hiit' | 'hero' | 'nutrition'): string {
  switch (key) {
    case 'strength':
      return ASSETS.workoutStrength;
    case 'hiit':
      return ASSETS.workoutHiit;
    case 'nutrition':
      return ASSETS.nutritionMeal;
    case 'hero':
    default:
      return ASSETS.heroGymInterior;
  }
}
