import { AdBanner } from '../components/AdBanner';
import { useStore } from '../hooks/useStore';
import { motion } from 'motion/react';
import { HeaderComponent } from '../components/HeaderComponent';
import { ExamsComponent } from '../components/ExamsComponent';
import { pageVariants, PAGE_TRANSITION } from '../animations/presets';

export function ExamsPage({ isHome = false }: { isHome?: boolean }) {
  const group = useStore((state) => state.selectedGroup);
  return (
    <motion.div
      className="exams-page-wrapper"
      style={{ flex: 1 }}
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={PAGE_TRANSITION}
    >
      <HeaderComponent title={'Экзамены'} backButton={!isHome} />
      {isHome && <AdBanner placement="schedule-top" className="ad-banner--page" context={{ group }} />}
      <ExamsComponent />
    </motion.div>
  );
}
