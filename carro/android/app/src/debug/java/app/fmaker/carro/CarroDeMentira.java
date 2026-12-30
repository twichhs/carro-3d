package app.fmaker.carro;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.hardware.HardwareBuffer;
import android.location.Location;
import android.media.Image;
import android.media.ImageReader;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.RemoteException;
import android.util.Log;
import androidx.car.app.HandshakeInfo;
import androidx.car.app.IAppHost;
import androidx.car.app.IAppManager;
import androidx.car.app.ICarApp;
import androidx.car.app.ICarHost;
import androidx.car.app.IOnDoneCallback;
import androidx.car.app.ISurfaceCallback;
import androidx.car.app.SurfaceContainer;
import androidx.car.app.constraints.IConstraintHost;
import androidx.car.app.model.Action;
import androidx.car.app.model.ActionStrip;
import androidx.car.app.model.Item;
import androidx.car.app.model.OnClickDelegate;
import androidx.car.app.model.Row;
import androidx.car.app.model.SearchTemplate;
import androidx.car.app.model.Template;
import androidx.car.app.model.TemplateWrapper;
import androidx.car.app.navigation.INavigationHost;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.serialization.Bundleable;
import androidx.car.app.serialization.BundlerException;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/**
 * Faz o papel do Android Auto, em outro processo: abre o serviço do app, oferece um quadro, lê os botões e toca neles.
 * Comandos: adb shell am start-foreground-service -n app.fmaker.carro/.CarroDeMentira --es faz "botao Para onde?"
 */
public final class CarroDeMentira extends Service {

    private static final String TAG = "Mentira";
    private final Handler fila = new Handler(Looper.getMainLooper());
    private ICarApp app;
    private IAppManager gerente;
    private ISurfaceCallback tela;
    private ImageReader quadro;
    private int quadros;
    private long desde;
    private int largura = 800, altura = 480, dpi = 160;
    private Template modelo;
    private int nivel = 7;
    private boolean escuro = true;
    private PowerManager.WakeLock acordado;
    private HandlerThread leitor;

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    @Override
    public int onStartCommand(Intent i, int f, int id) {
        NotificationManager n = getSystemService(NotificationManager.class);
        n.createNotificationChannel(new NotificationChannel("mentira", "Teste", NotificationManager.IMPORTANCE_LOW));
        Notification a = new Notification.Builder(this, "mentira").setSmallIcon(android.R.drawable.ic_menu_compass).setContentTitle("Carro de mentira").build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(7, a, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(7, a);
        if (acordado == null) {
            acordado = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "carro:mentira");
            acordado.acquire(3_600_000);
        }
        String[] faz = (i.getStringExtra("faz") == null ? "" : i.getStringExtra("faz")).split(" ", 2);
        try {
            fazer(faz[0], faz.length > 1 ? faz[1] : "");
        } catch (Exception e) {
            Log.e(TAG, "falhou " + faz[0], e);
        }
        return START_NOT_STICKY;
    }

    private void fazer(String o, String com) throws Exception {
        switch (o) {
            case "abrir" -> {
                if (!com.isEmpty()) {
                    String[] m = com.split("[x@]");
                    largura = Integer.parseInt(m[0]);
                    altura = Integer.parseInt(m[1]);
                    dpi = Integer.parseInt(m[2]);
                }
                bindService(new Intent("androidx.car.app.CarAppService").setComponent(new ComponentName(this, ServicoDoCarro.class)), ligacao, Context.BIND_AUTO_CREATE | Context.BIND_INCLUDE_CAPABILITIES);
            }
            case "fechar" -> {
                if (app != null) {
                    app.onAppPause(volta(null));
                    app.onAppStop(volta(null));
                    unbindService(ligacao);
                }
                app = null;
                gerente = null;
                tela = null;
                Log.i(TAG, "fechado");
            }
            case "botao" -> tocar(com);
            case "linha" -> {
                List<Item> l = ((SearchTemplate) modelo).getItemList().getItems();
                Row r = (Row) l.get(Integer.parseInt(com));
                Log.i(TAG, "toca na linha " + r.getTitle());
                clicar(r.getOnClickDelegate());
            }
            case "digitar" -> ((SearchTemplate) modelo).getSearchCallbackDelegate().sendSearchTextChanged(com, new Feito());
            case "voltar" -> gerente.onBackPressed(volta(null));
            case "toque" -> {
                String[] p = com.split(",");
                tela.onClick(Float.parseFloat(p[0]), Float.parseFloat(p[1]));
            }
            case "arrastar" -> {
                String[] p = com.split(",");
                for (int k = 0; k < 12; k++) {
                    fila.postDelayed(() -> {
                        try {
                            tela.onScroll(Float.parseFloat(p[0]) / 12, Float.parseFloat(p[1]) / 12);
                        } catch (RemoteException e) {
                            Log.e(TAG, "arrastar", e);
                        }
                    }, k * 16L);
                }
            }
            case "zoom" -> tela.onScale(largura / 2f, altura / 2f, Float.parseFloat(com));
            case "esconder" -> tela.onSurfaceDestroyed(Bundleable.create(new SurfaceContainer(null, largura, altura, dpi)), volta(null));
            case "mostrar" -> {
                if (!com.isEmpty()) {
                    String[] m = com.split("[x@]");
                    largura = Integer.parseInt(m[0]);
                    altura = Integer.parseInt(m[1]);
                    dpi = Integer.parseInt(m[2]);
                }
                oferecer();
            }
            case "area" -> {
                String[] p = com.split(",");
                Rect r = new Rect(Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2]), Integer.parseInt(p[3]));
                tela.onStableAreaChanged(r, volta(null));
                tela.onVisibleAreaChanged(r, volta(null));
            }
            case "escuro" -> {
                escuro = "sim".equals(com);
                app.onConfigurationChanged(configuracao(), volta(null));
            }
            case "parar" -> app.getManager("navigation", volta((r) -> ((androidx.car.app.navigation.INavigationManager) r).onStopNavigation(volta(null))));
            case "foto" -> foto(com);
            case "conta" -> {
                long agora = System.nanoTime();
                Log.i(TAG, String.format("%.1f quadros por segundo em %.1f s", (quadros * 1e9) / (agora - desde), (agora - desde) / 1e9));
                quadros = 0;
                desde = agora;
            }
            case "tela" -> contarTela();
            default -> Log.i(TAG, "pronto");
        }
    }

    private Configuration configuracao() {
        Configuration c = new Configuration(getResources().getConfiguration());
        c.uiMode = (c.uiMode & ~Configuration.UI_MODE_NIGHT_MASK) | (escuro ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
        c.densityDpi = dpi;
        c.screenWidthDp = (largura * 160) / dpi;
        c.screenHeightDp = (altura * 160) / dpi;
        return c;
    }

    /* ---------- a conversa com o app ---------- */

    private final ServiceConnection ligacao = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName n, IBinder b) {
            app = ICarApp.Stub.asInterface(b);
            try {
                app.getAppInfo(volta((x) -> Log.i(TAG, "app " + x)));
                app.onHandshakeCompleted(Bundleable.create(new HandshakeInfo(getPackageName(), nivel)), volta((x) -> {
                    app.onAppCreate(hospedeiro, new Intent(Intent.ACTION_MAIN), configuracao(), volta((y) -> {
                        app.onAppStart(volta(null));
                        app.onAppResume(volta(null));
                        app.getManager("app", new IOnDoneCallback.Stub() {
                            @Override
                            public int getInterfaceVersion() {
                                return 1;
                            }

                            @Override
                            public void onSuccess(Bundleable r) {
                                try {
                                    gerente = (IAppManager) r.get();
                                    pedirModelo();
                                } catch (BundlerException e) {
                                    Log.e(TAG, "gerente", e);
                                }
                            }

                            @Override
                            public void onFailure(Bundleable r) {
                                Log.e(TAG, "sem gerente");
                            }
                        });
                    }));
                }));
            } catch (RemoteException | BundlerException e) {
                Log.e(TAG, "conexão", e);
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName n) {
            Log.e(TAG, "O APP CAIU");
        }
    };

    private final ICarHost.Stub hospedeiro = new ICarHost.Stub() {
        @Override
        public int getInterfaceVersion() {
            return 1;
        }

        @Override
        public void startCarApp(Intent i) {}

        @Override
        public IBinder getHost(String tipo) {
            return switch (tipo) {
                case "app" -> aplicativo;
                case "navigation" -> navegacao;
                case "constraints" -> limites;
                default -> null;
            };
        }

        @Override
        public void finish() {
            Log.i(TAG, "o app pediu para sair");
        }
    };

    private final IAppHost.Stub aplicativo = new IAppHost.Stub() {
        @Override
        public int getInterfaceVersion() {
            return 1;
        }

        @Override
        public void invalidate() {
            fila.post(CarroDeMentira.this::pedirModelo);
        }

        @Override
        public void showToast(CharSequence t, int d) {
            Log.i(TAG, "recado: " + t);
        }

        @Override
        public void setSurfaceCallback(ISurfaceCallback c) {
            fila.post(() -> {
                tela = c;
                if (c != null) oferecer();
            });
        }

        @Override
        public void sendLocation(Location l) {}

        @Override
        public void showAlert(Bundleable a) {}

        @Override
        public void dismissAlert(int id) {}

        @Override
        public Bundleable openMicrophone(Bundleable p) {
            return null;
        }
    };

    private final INavigationHost.Stub navegacao = new INavigationHost.Stub() {
        @Override
        public int getInterfaceVersion() {
            return 1;
        }

        @Override
        public void navigationStarted() {
            Log.i(TAG, "VIAGEM COMEÇOU");
        }

        @Override
        public void navigationEnded() {
            Log.i(TAG, "VIAGEM TERMINOU");
        }

        @Override
        public void updateTrip(Bundleable t) {}
    };

    private final IConstraintHost.Stub limites = new IConstraintHost.Stub() {
        @Override
        public int getInterfaceVersion() {
            return 1;
        }

        @Override
        public int getContentLimit(int tipo) {
            return 6;
        }

        @Override
        public boolean isAppDrivenRefreshEnabled() {
            return true;
        }
    };

    private interface Depois {
        void com(Object r) throws RemoteException;
    }

    private IOnDoneCallback volta(Depois d) {
        return new IOnDoneCallback.Stub() {
            @Override
            public int getInterfaceVersion() {
                return 1;
            }

            @Override
            public void onSuccess(Bundleable r) {
                fila.post(() -> {
                    try {
                        if (d != null) d.com(r == null ? null : r.get());
                    } catch (RemoteException | BundlerException e) {
                        Log.e(TAG, "volta", e);
                    }
                });
            }

            @Override
            public void onFailure(Bundleable r) {
                try {
                    Log.e(TAG, "O APP RECUSOU: " + (r != null && r.get() instanceof androidx.car.app.FailureResponse f ? f.getStackTrace() : r));
                } catch (BundlerException e) {
                    Log.e(TAG, "O APP RECUSOU", e);
                }
            }
        };
    }

    private static final class Feito implements androidx.car.app.OnDoneCallback {}

    private void pedirModelo() {
        if (gerente == null) return;
        try {
            gerente.getTemplate(volta((r) -> {
                modelo = ((TemplateWrapper) r).getTemplate();
                contarTela();
            }));
        } catch (RemoteException e) {
            Log.e(TAG, "modelo", e);
        }
    }

    private void contarTela() {
        if (modelo instanceof NavigationTemplate n) {
            Log.i(TAG, "MAPA botões " + nomes(n.getActionStrip()) + " no mapa " + nomes(n.getMapActionStrip()));
        } else if (modelo instanceof SearchTemplate s) {
            List<String> l = new ArrayList<>();
            if (s.getItemList() != null) for (Item i : s.getItemList().getItems()) l.add(((Row) i).getTitle() + (((Row) i).getTexts().isEmpty() ? "" : " (" + ((Row) i).getTexts().get(0) + ")"));
            Log.i(TAG, "BUSCA " + (s.isLoading() ? "carregando" : l.toString()));
        } else Log.i(TAG, "tela " + modelo);
    }

    private static List<String> nomes(ActionStrip a) {
        List<String> l = new ArrayList<>();
        if (a != null) for (Action x : a.getActions()) l.add(nome(x));
        return l;
    }

    private static String nome(Action x) {
        if (x.getTitle() != null) return x.getTitle().toString();
        if (x.getType() == Action.TYPE_PAN) return "mover";
        return x.getIcon() == null || x.getIcon().getIcon() == null ? "?" : "#" + x.getIcon().getIcon().getResId();
    }

    /** Pelo nome, ou pela posição a partir de 0 */
    private void tocar(String qual) {
        List<Action> l = ((NavigationTemplate) modelo).getActionStrip().getActions();
        for (int k = 0; k < l.size(); k++) {
            if (!nome(l.get(k)).equals(qual) && !String.valueOf(k).equals(qual)) continue;
            Log.i(TAG, "toca em " + nome(l.get(k)));
            clicar(l.get(k).getOnClickDelegate());
            return;
        }
        Log.e(TAG, "não há o botão " + qual);
    }

    private void clicar(OnClickDelegate d) {
        d.sendClick(new Feito());
    }

    /* ---------- o quadro ---------- */

    private void oferecer() {
        if (leitor == null) {
            leitor = new HandlerThread("quadros");
            leitor.start();
        }
        quadro = Build.VERSION.SDK_INT >= 29 ? ImageReader.newInstance(largura, altura, PixelFormat.RGBA_8888, 4, HardwareBuffer.USAGE_GPU_COLOR_OUTPUT | HardwareBuffer.USAGE_GPU_SAMPLED_IMAGE | HardwareBuffer.USAGE_CPU_READ_OFTEN) : ImageReader.newInstance(largura, altura, PixelFormat.RGBA_8888, 4);
        desde = System.nanoTime();
        quadros = 0;
        quadro.setOnImageAvailableListener((r) -> {
            Image nova = r.acquireLatestImage();
            if (nova == null) return;
            if (ultima != null) ultima.close();
            ultima = nova;
            quadros++;
        }, new Handler(leitor.getLooper()));
        try {
            tela.onSurfaceAvailable(Bundleable.create(new SurfaceContainer(quadro.getSurface(), largura, altura, dpi)), volta(null));
            // como o Android Auto: a faixa dos botões, no alto, fica de fora da área garantida
            Rect r = new Rect(0, (72 * dpi) / 160, largura, altura);
            tela.onStableAreaChanged(r, volta(null));
            tela.onVisibleAreaChanged(r, volta(null));
        } catch (RemoteException | BundlerException e) {
            Log.e(TAG, "oferecer", e);
        }
    }

    /** Fica guardada: com o app descansando não chega quadro novo para fotografar */
    private Image ultima;

    private void foto(String nome) {
        new Handler(leitor.getLooper()).post(() -> {
            Image.Plane p = ultima.getPlanes()[0];
            Bitmap b = Bitmap.createBitmap(p.getRowStride() / p.getPixelStride(), ultima.getHeight(), Bitmap.Config.ARGB_8888);
            b.copyPixelsFromBuffer(p.getBuffer().rewind());
            try (FileOutputStream s = new FileOutputStream(new File(getFilesDir(), nome + ".png"))) {
                Bitmap.createBitmap(b, 0, 0, ultima.getWidth(), ultima.getHeight()).compress(Bitmap.CompressFormat.PNG, 100, s);
                Log.i(TAG, "foto " + nome);
            } catch (Exception e) {
                Log.e(TAG, "foto", e);
            }
        });
    }
}
