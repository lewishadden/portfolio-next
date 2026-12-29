import { ogContentType, ogSize, renderPageCard } from '@/app/_og/OgImage';

export const alt = 'Lewis Hadden’s work experience at IBM, Sopra Steria, ERGO and ADP';
export const size = ogSize;
export const contentType = ogContentType;

export default function OpenGraphImage() {
  return renderPageCard({
    station: 'experience',
    label: 'Experience',
    title: ['Nine years,', 'four enterprises'],
    text: ['IBM, Sopra Steria, ERGO and ADP,', 'from QA tester to lead engineer.'],
  });
}
