import { getImageProps } from 'next/image';

type Props = { name: string; width: number; height: number; phone: readonly [number, number]; alt: string; className?: string; priority?: boolean };

/** A demo workspace screenshot. Phones get a screenshot taken on a phone, so its text stays readable. */
export function Shot({ name, width, height, phone, alt, className, priority }: Props) {
  const common = { alt, loading: priority ? ('eager' as const) : ('lazy' as const), fetchPriority: priority ? ('high' as const) : undefined };
  const { props: small } = getImageProps({ ...common, src: `/landing/${name}-phone.webp`, width: phone[0], height: phone[1], sizes: '100vw' });
  const { props: wide } = getImageProps({ ...common, src: `/landing/${name}.webp`, width, height, sizes: '(max-width: 75rem) 100vw, 75rem' });
  return (
    <picture>
      <source media="(max-width: 40rem)" srcSet={small.srcSet} sizes={small.sizes} width={phone[0]} height={phone[1]} />
      <img {...wide} alt={alt} className={className} />
    </picture>
  );
}
