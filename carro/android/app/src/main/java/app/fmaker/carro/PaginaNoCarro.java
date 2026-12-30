package app.fmaker.carro;

import android.annotation.SuppressLint;
import android.app.Presentation;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.location.Location;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.util.SparseArray;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import androidx.webkit.WebViewAssetLoader;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * A página do app na tela do carro. O Android Auto só oferece um quadro vazio para desenhar; aqui ele vira uma tela
 * virtual, com uma janela e a mesma página do celular dentro. O combinado de mensagens está em src/nativo.ts.
 */
final class PaginaNoCarro implements SurfaceCallback {

    /** O mesmo endereço do app no celular: é o que faz os dois dividirem as preferências guardadas */
    private static final String ENDERECO = "https://localhost/index.html?direto";
    private static final int FUNDO = 0xff0b0d10;

    private final CarContext carro;
    private final Handler fila = new Handler(Looper.getMainLooper());
    private final List<JSONObject> espera = new ArrayList<>();
    private final SparseArray<Consumer<JSONArray>> perguntas = new SparseArray<>();
    private Runnable aoMudar = () -> {};
    private int numero;

    private VirtualDisplay tela;
    private int[] medida;
    private Presentation janela;
    private WebView pagina;
    private boolean pronta;

    private JSONObject situacao = new JSONObject();
    private Location ultima;
    private boolean escuro;
    private boolean temGps = true;
    private Rect estavel, visivel;

    PaginaNoCarro(CarContext carro) {
        this.carro = carro;
    }

    /* ---------- o quadro que o carro oferece ---------- */

    @Override
    public void onSurfaceAvailable(@NonNull SurfaceContainer quadro) {
        Surface onde = quadro.getSurface();
        if (onde == null) return;
        int[] nova = { quadro.getWidth(), quadro.getHeight(), quadro.getDpi() };
        if (tela == null) {
            tela = carro.getSystemService(DisplayManager.class).createVirtualDisplay("Carro 3D", nova[0], nova[1], nova[2], onde, 0);
        } else {
            tela.resize(nova[0], nova[1], nova[2]);
            tela.setSurface(onde);
        }
        boolean mudou = !Arrays.equals(medida, nova);
        medida = nova;
        if (mudou || !janela.isShowing()) abrirJanela();
    }

    /** Outro app tomou a tela do carro: para de desenhar, mas a viagem e os avisos continuam */
    @Override
    public void onSurfaceDestroyed(@NonNull SurfaceContainer quadro) {
        if (tela != null) tela.setSurface(null);
    }

    private void abrirJanela() {
        Presentation velha = janela;
        janela = new Presentation(carro, tela.getDisplay(), R.style.TelaDoCarro);
        if (pagina == null) criarPagina();
        else ((ViewGroup) pagina.getParent()).removeView(pagina);
        if (velha != null) velha.dismiss();
        janela.setContentView(pagina);
        janela.show();
    }

    @SuppressLint("SetJavaScriptEnabled") // só abre o que veio dentro do APK
    private void criarPagina() {
        pronta = false;
        pagina = new WebView(janela.getContext());
        pagina.setBackgroundColor(FUNDO);
        WebSettings jeito = pagina.getSettings();
        jeito.setJavaScriptEnabled(true);
        jeito.setDomStorageEnabled(true);
        jeito.setTextZoom(100); // o tamanho de letra do celular não vale na tela do carro
        pagina.addJavascriptInterface(new Ponte(), "nativo");
        WebViewAssetLoader arquivos = new WebViewAssetLoader.Builder().setDomain("localhost").addPathHandler("/", new DeDentro(carro)).build();
        pagina.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest pedido) {
                return arquivos.shouldInterceptRequest(pedido.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest pedido) {
                return true; // nenhum link abre na tela do carro
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail motivo) {
                Log.e("Carro", "A página do carro caiu; abrindo de novo");
                recomecar();
                return true;
            }
        });
        pagina.loadUrl(ENDERECO);
    }

    /** A página caiu, quase sempre por falta de memória: abre outra e retoma a viagem */
    private void recomecar() {
        JSONObject destino = viagem();
        ((ViewGroup) pagina.getParent()).removeView(pagina);
        pagina.destroy();
        criarPagina();
        janela.setContentView(pagina);
        if (destino != null) irPara(destino, true);
    }

    void fechar() {
        if (janela != null) janela.dismiss();
        if (pagina != null) pagina.destroy();
        if (tela != null) tela.release();
        janela = null;
        pagina = null;
        tela = null;
        pronta = false;
    }

    /* ---------- toques e gestos ---------- */

    @Override
    public void onClick(float x, float y) {
        if (pagina == null) return;
        long agora = SystemClock.uptimeMillis();
        for (int acao : new int[] { MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP }) {
            MotionEvent toque = MotionEvent.obtain(agora, agora + (acao == MotionEvent.ACTION_UP ? 50 : 0), acao, x, y, 0);
            toque.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            pagina.dispatchTouchEvent(toque);
            toque.recycle();
        }
    }

    @Override
    public void onScroll(float dx, float dy) {
        dizer("arrastar", "dx", -dx, "dy", -dy);
    }

    @Override
    public void onScale(float x, float y, float fator) {
        if (fator > 0) dizer("aproximar", "fator", fator);
    }

    /* ---------- a parte da tela que o Android Auto não cobre ---------- */

    @Override
    public void onVisibleAreaChanged(@NonNull Rect area) {
        visivel = area;
        contarArea();
    }

    @Override
    public void onStableAreaChanged(@NonNull Rect area) {
        estavel = area;
        contarArea();
    }

    private void contarArea() {
        if (medida != null) dizer("area", "visivel", lados(visivel), "estavel", lados(estavel), "largura", medida[0], "altura", medida[1]);
    }

    private static Object lados(Rect r) {
        return r == null || r.isEmpty() ? null : new JSONArray(List.of(r.left, r.top, r.right, r.bottom));
    }

    /* ---------- o que o app conta para a página ---------- */

    void escurecer(boolean sim) {
        escuro = sim;
        dizer("escuro", "sim", sim);
    }

    void temGps(boolean sim) {
        if (sim == temGps) return;
        temGps = sim;
        if (pronta) dizer(sim ? "comGps" : "semGps");
        aoMudar.run();
    }

    boolean temGps() {
        return temGps;
    }

    void mandar(Location l) {
        ultima = l;
        temGps(true);
        if (!pronta) return; // só a mais nova interessa: vai quando a página abrir
        double idade = (SystemClock.elapsedRealtimeNanos() - l.getElapsedRealtimeNanos()) / 1e6;
        dizer("posicao", "lat", l.getLatitude(), "lon", l.getLongitude(), "rumo", l.hasBearing() ? l.getBearing() : null, "v", l.hasSpeed() ? l.getSpeed() : null, "precisao", l.hasAccuracy() ? l.getAccuracy() : 50, "idade", idade);
    }

    void fazer(String oQue) {
        dizer("fazer", "oque", oQue);
    }

    void irPara(JSONObject destino, boolean partir) {
        dizer("ir", "destino", destino, "partir", partir);
    }

    /** `pedido` é {tipo: procurar, texto} ou o que veio na linha de uma resposta anterior */
    void perguntar(JSONObject pedido, Consumer<JSONArray> aoResponder) {
        perguntas.put(++numero, aoResponder);
        try {
            pedido.put("numero", numero);
        } catch (JSONException impossivel) {
            throw new IllegalStateException(impossivel);
        }
        entregar(pedido);
    }

    private void dizer(String tipo, Object... pares) {
        JSONObject m = new JSONObject();
        try {
            m.put("tipo", tipo);
            for (int i = 0; i < pares.length; i += 2) m.put((String) pares[i], pares[i + 1] == null ? JSONObject.NULL : pares[i + 1]);
        } catch (JSONException invalido) {
            Log.w("Carro", "Mensagem perdida: " + tipo, invalido);
            return;
        }
        entregar(m);
    }

    void entregar(JSONObject m) {
        if (pronta) pagina.evaluateJavascript("doNativo(" + m + ")", null);
        else espera.add(m);
    }

    /* ---------- o que a página conta para o app ---------- */

    void aoMudar(Runnable avisar) {
        aoMudar = avisar;
    }

    String fase() {
        return situacao.optString("fase", "parado");
    }

    boolean vale(String nome) {
        return situacao.optBoolean(nome);
    }

    /** O destino de quem está sendo guiado de verdade, ou null */
    JSONObject viagem() {
        return "guiando".equals(fase()) && !vale("simulando") ? situacao.optJSONObject("destino") : null;
    }

    int quantos(String nome) {
        return situacao.optInt(nome);
    }

    /** Os métodos chamados pelo JavaScript chegam em outra linha de execução; tudo aqui passa para a principal */
    private final class Ponte {

        @JavascriptInterface
        public void pronta() {
            fila.post(() -> {
                if (pagina == null || pronta) return;
                pronta = true;
                escurecer(escuro);
                contarArea();
                if (!temGps) dizer("semGps");
                else if (ultima != null) mandar(ultima);
                for (JSONObject m : espera) entregar(m);
                espera.clear();
            });
        }

        @JavascriptInterface
        public void situacao(String json) {
            fila.post(() -> {
                try {
                    situacao = new JSONObject(json);
                } catch (JSONException invalido) {
                    return;
                }
                aoMudar.run();
            });
        }

        @JavascriptInterface
        public void resposta(int de, String json) {
            fila.post(() -> {
                Consumer<JSONArray> aoResponder = perguntas.get(de);
                perguntas.remove(de);
                try {
                    if (aoResponder != null) aoResponder.accept(new JSONArray(json));
                } catch (JSONException invalido) {
                    Log.w("Carro", "Resposta que não deu para ler", invalido);
                }
            });
        }

        @JavascriptInterface
        public void tocar(String notas) {
            fila.post(() -> {
                try {
                    Som.tocar(carro, new JSONArray(notas));
                } catch (JSONException | RuntimeException falhou) {
                    Log.w("Carro", "O aviso não tocou", falhou);
                }
            });
        }
    }
}
