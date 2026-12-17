import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { COMPOSITE_HTML, type CompositeJob } from '../services/composite';

export interface CompositorHandle {
  run: (job: CompositeJob) => Promise<string>;
}

interface Pending {
  resolve: (dataUrl: string) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export const Compositor = forwardRef<CompositorHandle>(function Compositor(_props, ref) {
  const web = useRef<WebView<object>>(null);
  const ready = useRef<Promise<void> | null>(null);
  const markReady = useRef<(() => void) | null>(null);
  const pending = useRef<Pending | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  if (!ready.current) {
    ready.current = new Promise<void>((resolve) => {
      markReady.current = resolve;
    });
  }

  const onMessage = (event: WebViewMessageEvent) => {
    let msg: { ready?: boolean; ok?: boolean; dataUrl?: string; error?: string };
    try {
      msg = JSON.parse(event.nativeEvent.data) as typeof msg;
    } catch {
      return;
    }
    if (msg.ready) {
      markReady.current?.();
      return;
    }
    const job = pending.current;
    pending.current = null;
    if (!job) return;
    clearTimeout(job.timer);
    if (msg.ok && msg.dataUrl) job.resolve(msg.dataUrl);
    else job.reject(new Error(msg.error || 'Birleştirme başarısız'));
  };

  useImperativeHandle(ref, () => ({
    run(job: CompositeJob) {
      const next = queue.current.then(() => runOne(job));
      queue.current = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    },
  }));

  function runOne(job: CompositeJob): Promise<string> {
    return new Promise((resolve, reject) => {
      const start = async () => {
        await ready.current;
        if (pending.current) {
          reject(new Error('Birleştirici meşgul'));
          return;
        }
        const timer = setTimeout(() => {
          pending.current = null;
          reject(new Error('Birleştirme zaman aşımına uğradı'));
        }, 30000);
        pending.current = { resolve, reject, timer };
        web.current?.postMessage(JSON.stringify(job));
      };
      start().catch(reject);
    });
  }

  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView<object>
        ref={web}
        originWhitelist={['*']}
        source={{ html: COMPOSITE_HTML }}
        onMessage={onMessage}
        javaScriptEnabled
        scrollEnabled={false}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 8, height: 8, opacity: 0, left: 0, top: 0 },
});
