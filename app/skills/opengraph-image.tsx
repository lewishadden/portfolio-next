import { ogContentType, ogSize, renderPageCard } from '@/app/_og/OgImage';
import { fillCounts } from '@/utils/contentCounts';

export const alt = 'The technologies Lewis Hadden works with';
export const size = ogSize;
export const contentType = ogContentType;

export default function OpenGraphImage() {
  return renderPageCard({
    station: 'skills',
    label: 'Skills',
    title: fillCounts(['{skillCount} tools', 'of the trade']),
    text: ['React, Next.js, TypeScript, Node.js,', 'Azure, AWS, testing and DevOps.'],
  });
}
