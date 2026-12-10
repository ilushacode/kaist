/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ComponentType, KeyboardEvent, ReactNode } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { SPRING_MODAL } from '../animations/presets';
import {
  modalBackdropVariants,
  modalSheetVariants,
} from '../animations/variants';

interface ModalContextValue {
  openModal: <P extends object>(
    component: ComponentType<P & { closeModal?: () => void }>,
    props?: P
  ) => void;
  closeModal: () => void;
}

const ModalContext = createContext<ModalContextValue | null>(null);

interface ModalState {
  ModalComponent: ComponentType<any>;
  props: Record<string, unknown>;
  key: number;
}

export function RoutedModalProvider({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  return <ModalProvider routeKey={key}>{children}</ModalProvider>;
}

export function ModalProvider({
  children, routeKey,
}: { children: ReactNode; routeKey?: string }) {
  const [modal, setModal] = useState<ModalState | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const previousRoute = useRef(routeKey);
  const generation = useRef(0);

  const openModal = useCallback(
    <P extends object>(
      ModalComponent: ComponentType<P & { closeModal?: () => void }>,
      props: P = {} as P
    ) => {
      // Replacing a sheet (e.g. lesson → teacher) still returns to the
      // original trigger in the page, not to the exiting sheet.
      const current = document.activeElement;
      if (!opener.current && current instanceof HTMLElement && current !== document.body &&
          !current.closest('.modal-sheet')) {
        opener.current = current;
      }
      setModal({
        ModalComponent: ModalComponent as ComponentType<any>,
        props: props as Record<string, unknown>,
        key: ++generation.current,
      });
    },
    []
  );

  const closeModal = useCallback(() => setModal(null), []);
  const value = useMemo(() => ({ openModal, closeModal }), [openModal, closeModal]);

  useLayoutEffect(() => {
    if (previousRoute.current !== routeKey) {
      previousRoute.current = routeKey;
      opener.current = null;
      closeModal();
    } else if (!modal && opener.current) {
      const restore = opener.current;
      opener.current = null;
      if (restore.isConnected) restore.focus({ preventScroll: true });
    }
  }, [modal, routeKey, closeModal]);

  return (
    <ModalContext.Provider value={value}>
      <div style={{ display: 'contents' }} inert={modal !== null}>{children}</div>
      <AnimatePresence>
        {modal && <ModalSheet key={modal.key} modal={modal} closeModal={closeModal} />}
      </AnimatePresence>
    </ModalContext.Provider>
  );
}

const FOCUSABLE = 'button, a[href], input, select, textarea, iframe, [tabindex], [contenteditable="true"]';

function ModalSheet({ modal, closeModal }: { modal: ModalState; closeModal: () => void }) {
  const present = useIsPresent();
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const [bodyAtTop, setBodyAtTop] = useState(true);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    const heading = bodyRef.current?.querySelector('h1,h2');
    if (heading) {
      if (!heading.id) heading.id = headingId;
      sheet?.setAttribute('aria-labelledby', heading.id);
    }
    if (!sheet?.contains(document.activeElement)) {
      closeRef.current?.focus({ preventScroll: true });
    }
  }, [headingId]);

  useLayoutEffect(() => {
    if (!present) return;
    // После удаления активного поля (например, сохранения задачи) фокус
    // может оказаться на body. Escape должен закрывать и такое окно.
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      closeModal();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [present, closeModal]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    const elements = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.tabIndex >= 0 && !el.matches(':disabled, input[type="hidden"]') &&
        !el.closest('[hidden], [inert], [aria-hidden="true"]') &&
        getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length > 0
    );
    const first = elements[0];
    const last = elements.at(-1);
    const active = document.activeElement;
    if (!first || !last) {
      event.preventDefault();
      sheet.focus();
    } else if (!(active instanceof HTMLElement) || !elements.includes(active) ||
      (event.shiftKey ? active === first : active === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  return (
    <motion.div
      className="modal-backdrop"
      variants={modalBackdropVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={{ duration: 0.18, ease: 'easeOut' }}
      inert={!present}
      aria-hidden={!present}
      onClick={closeModal}
    >
      <motion.div
        ref={sheetRef}
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Диалог"
        tabIndex={-1}
        variants={modalSheetVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={SPRING_MODAL}
        drag={bodyAtTop ? 'y' : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 120 || info.velocity.y > 500) closeModal();
        }}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="modal-sheet__drag-handle" aria-hidden="true" />
        <button ref={closeRef} type="button" className="modal-sheet__close" aria-label="Закрыть окно" onClick={closeModal}>
          <X size={20} aria-hidden="true" />
        </button>
        <div className="modal-sheet__body" ref={bodyRef}
          onScroll={(event) => setBodyAtTop(event.currentTarget.scrollTop <= 0)}>
          <modal.ModalComponent {...modal.props} closeModal={closeModal} />
        </div>
      </motion.div>
    </motion.div>
  );
}

export function useModal(): ModalContextValue {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error('useModal must be used within ModalProvider');
  return ctx;
}