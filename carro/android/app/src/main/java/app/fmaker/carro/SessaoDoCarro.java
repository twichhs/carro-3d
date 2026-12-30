package app.fmaker.carro;

import android.content.Intent;
import android.content.res.Configuration;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.car.app.AppManager;
import androidx.car.app.Screen;
import androidx.car.app.Session;
import androidx.car.app.navigation.NavigationManager;
import androidx.car.app.navigation.NavigationManagerCallback;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;

/** Uma conexão com o carro, do momento em que o app abre na tela dele até desconectar. */
final class SessaoDoCarro extends Session implements DefaultLifecycleObserver {

    private static final long ESPERA_DO_GPS = 8000;

    private final ServicoDoCarro servico;
    private PaginaNoCarro pagina;
    private Localizacao gps;
    private final Handler fila = new Handler(Looper.getMainLooper());
    private boolean guiando;

    SessaoDoCarro(ServicoDoCarro servico) {
        this.servico = servico;
        getLifecycle().addObserver(this);
    }

    @NonNull
    @Override
    public Screen onCreateScreen(@NonNull Intent pedido) {
        gps = new Localizacao(getCarContext(), (posicao) -> {
            fila.removeCallbacks(semResposta);
            pagina.mandar(posicao);
        });
        pagina = new PaginaNoCarro(getCarContext());
        TelaDoMapa tela = new TelaDoMapa(getCarContext(), pagina, this::ligarGps);
        pagina.aoMudar(() -> {
            contarAoAndroidAuto();
            tela.invalidate();
        });
        getCarContext().getCarService(AppManager.class).setSurfaceCallback(pagina);
        getCarContext().getCarService(NavigationManager.class).setNavigationManagerCallback(new NavigationManagerCallback() {
            @Override
            public void onStopNavigation() {
                // outro app de navegação começou a guiar
                pagina.fazer("encerrar");
            }
        });
        pagina.escurecer(getCarContext().isDarkMode());
        ligarGps();
        Central.conectar(pagina, this::ligarGps);
        return tela;
    }

    private void ligarGps() {
        servico.avisarQueUsaOGps();
        gps.desligar();
        gps.ligar();
        fila.removeCallbacks(semResposta);
        if (Localizacao.sempre(getCarContext())) pagina.temGps(true);
        else fila.postDelayed(semResposta, Localizacao.permitida(getCarContext()) ? ESPERA_DO_GPS : 0);
    }

    /** Liberado só "durante o uso", o Android costuma calar o GPS com o app fechado no celular */
    private final Runnable semResposta = () -> pagina.temGps(false);

    /** O Android Auto precisa saber quando há uma viagem, para calar os outros apps de navegação */
    private void contarAoAndroidAuto() {
        boolean agora = "guiando".equals(pagina.fase());
        if (agora == guiando) return;
        guiando = agora;
        NavigationManager navegacao = getCarContext().getCarService(NavigationManager.class);
        if (agora) navegacao.navigationStarted();
        else navegacao.navigationEnded();
    }

    @Override
    public void onCarConfigurationChanged(@NonNull Configuration nova) {
        if (pagina != null) pagina.escurecer(getCarContext().isDarkMode());
    }

    @Override
    public void onDestroy(@NonNull LifecycleOwner dono) {
        if (pagina == null) return;
        Central.desconectar(pagina);
        if (guiando) getCarContext().getCarService(NavigationManager.class).navigationEnded();
        fila.removeCallbacks(semResposta);
        gps.desligar();
        pagina.fechar();
        servico.pararDeAvisar();
    }
}
