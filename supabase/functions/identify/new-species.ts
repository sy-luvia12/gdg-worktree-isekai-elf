// Pl@ntNet 후보가 plant_species 에 없을 때 새 행의 내용을 만든다. AI 담당이 채운다 (README 참고).

export type NewSpecies = {
  scientific_name: string;
  genus: string;
  family: string;
};

export type SpeciesInfo = {
  korean_name: string;
  korean_name_source: 'standard' | 'dictionary' | 'llm';
  family_ko: string;
  description: string;
  light: string;
  water_interval_days: number;
  nutrient_interval_days: number | null;
  repot_interval_days: number | null;
};

/** null 을 돌려주면 그 후보는 저장하지 않고 응답에서 뺀다. */
export async function describeNewSpecies(_species: NewSpecies): Promise<SpeciesInfo | null> {
  return null;
}
