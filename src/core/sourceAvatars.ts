import srcHf from '../assets/images/src_hf_1798700128880.jpg';
import srcSpacesAc from '../assets/images/src_spaces_ac_1798700131944.jpg';
import srcBaoyu from '../assets/images/src_baoyu_1798700129885.jpg';
import srcLilianWeng from '../assets/images/src_lilian_weng_1798700128880.jpg';
import srcNatureEee from '../assets/images/src_nature_eee_1798700152457.jpg';
import srcNatureEnergy from '../assets/images/src_nature_energy_1798700181614.jpg';
import srcIeee from '../assets/images/src_ieee_1798700179763.jpg';
import srcPytorch from '../assets/images/src_pytorch_1798700222641.jpg';
import srcRaschka from '../assets/images/src_raschka_1798700223411.jpg';
import srcGoogleResearch from '../assets/images/src_google_research_1798700223877.jpg';
import srcZaobao from '../assets/images/src_zaobao_1798700181336.jpg';
import srcNytimes from '../assets/images/src_nytimes_1798700223729.jpg';
import srcDw from '../assets/images/src_dw_1798700181531.jpg';
import srcBbc from '../assets/images/src_bbc_1798700225448.jpg';
import srcAljazeera from '../assets/images/src_aljazeera_1798700203855.jpg';
import { NewsCategory } from './newsCategory';

const ARXIV_AVATAR_URL = '/assets/aistudio/image_aec5101a.png';

const ARXIV_SOURCE_IDS = new Set([
  'arxiv-cs-ai',
  'arxiv-cs-lg',
  'arxiv-cs-cl',
  'arxiv-eess-sy',
  'arxiv-eess-sp',
]);

const SOURCE_AVATAR_MAP: Record<string, string> = {
  'hf-daily-papers': srcHf,
  'hf-blog': srcHf,
  'spaces-ac': srcSpacesAc,
  'baoyu-tech': srcBaoyu,
  'lilian-weng': srcLilianWeng,
  'arxiv-cs-ai': ARXIV_AVATAR_URL,
  'arxiv-cs-lg': ARXIV_AVATAR_URL,
  'arxiv-cs-cl': ARXIV_AVATAR_URL,
  'raschka-ai': srcRaschka,
  'pytorch-blog': srcPytorch,
  'google-research': srcGoogleResearch,
  'arxiv-eess-sy': ARXIV_AVATAR_URL,
  'arxiv-eess-sp': ARXIV_AVATAR_URL,
  'nature-eee': srcNatureEee,
  'nature-energy': srcNatureEnergy,
  'ieee-spectrum-power': srcIeee,
  'zaobao-zh': srcZaobao,
  'nytimes-zh': srcNytimes,
  'dw-zh': srcDw,
  'bbc-world': srcBbc,
  'aljazeera-all': srcAljazeera,
};

/**
 * Returns the source avatar artwork for a given subscription source.
 * Used cleanly whenever an article has no native thumbnail (or the thumbnail fails to load).
 */
export function getSourceAvatar(
  sourceId: string,
  category?: string | null
): string {
  const mapped = SOURCE_AVATAR_MAP[sourceId];
  if (mapped) return mapped;
  if (category === NewsCategory.powerProtection) return srcNatureEee;
  if (category === NewsCategory.worldPolitics) return srcZaobao;
  return ARXIV_AVATAR_URL;
}

/**
 * Returns true when a source avatar is a wide wordmark logo (e.g. arXiv)
 * that should be rendered with object-contain on a crisp white canvas so nothing gets cropped.
 */
export function isContainAvatar(
  sourceId: string,
  category?: string | null
): boolean {
  if (ARXIV_SOURCE_IDS.has(sourceId)) return true;
  if (!SOURCE_AVATAR_MAP[sourceId] && category !== NewsCategory.powerProtection && category !== NewsCategory.worldPolitics) {
    return true;
  }
  return false;
}
