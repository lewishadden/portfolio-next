import { ogContentType, ogSize, renderPageCard } from '@/app/_og/OgImage';
import { fillCounts } from '@/utils/contentCounts';

export const alt = 'Projects by Lewis Hadden';
export const size = ogSize;
export const contentType = ogContentType;

export default function OpenGraphImage() {
  return renderPageCard({
    station: 'projects',
    label: 'Projects',
    title: fillCounts(['{projectCount} projects,', 'up close']),
    text: ['From an AI Chrome extension', 'to payroll at enterprise scale.'],
  });
}
