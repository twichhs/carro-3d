package app.fmaker.carro;

import static android.Manifest.permission.ACCESS_BACKGROUND_LOCATION;
import static android.Manifest.permission.ACCESS_COARSE_LOCATION;
import static android.Manifest.permission.ACCESS_FINE_LOCATION;

import androidx.annotation.DrawableRes;
import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.CarToast;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.ActionStrip;
import androidx.car.app.model.CarColor;
import androidx.car.app.model.CarIcon;
import androidx.car.app.model.Template;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.core.graphics.drawable.IconCompat;
import java.util.List;

/** A tela principal no carro: a página ao fundo e, por cima, os botões que o Android Auto desenha (no máximo quatro). */
final class TelaDoMapa extends Screen {

    private static final CarColor AZUL = CarColor.createCustom(0xff2563eb, 0xff2563eb);

    private final PaginaNoCarro pagina;
    private final Runnable aoLiberarGps;

    TelaDoMapa(CarContext carro, PaginaNoCarro pagina, Runnable aoLiberarGps) {
        super(carro);
        this.pagina = pagina;
        this.aoLiberarGps = aoLiberarGps;
    }

    @NonNull
    @Override
    public Template onGetTemplate() {
        // o botão "mover" é o que faz o Android Auto entregar os gestos no mapa; em tela de toque ele costuma ficar escondido.
        // Só ele fica ali: é o canto de baixo à direita, onde a página mostra a hora da chegada
        ActionStrip noMapa = new ActionStrip.Builder().addAction(new Action.Builder(Action.PAN).setIcon(icone(R.drawable.ic_mover)).build()).build();
        return new NavigationTemplate.Builder().setActionStrip(botoes()).setMapActionStrip(noMapa).build();
    }

    private ActionStrip botoes() {
        ActionStrip.Builder b = new ActionStrip.Builder();
        boolean longe = pagina.vale("longe");
        Action centralizar = botao(R.drawable.ic_centro, null, "centralizar");
        switch (pagina.fase()) {
            case "escolhendo" -> {
                if (!pagina.vale("calculando")) {
                    boolean comGps = pagina.vale("comGps");
                    b.addAction(comGps ? principal("Iniciar", "partir") : principal("Simular", "simular"));
                    if (pagina.quantos("rotas") > 1) b.addAction(botao(R.drawable.ic_rota, "Outra", "outra"));
                    if (longe) b.addAction(centralizar);
                    else if (comGps) b.addAction(botao(R.drawable.ic_seguir, null, "simular"));
                }
                b.addAction(botao(R.drawable.ic_fechar, null, "cancelar"));
            }
            case "guiando" -> {
                if (pagina.vale("simulando")) b.addAction(botao(pagina.vale("pausada") ? R.drawable.ic_seguir : R.drawable.ic_pausa, null, "pausar"));
                b.addAction(longe ? centralizar : botao(pagina.vale("doAlto") ? R.drawable.ic_carro : R.drawable.ic_mapa, null, "vista"));
                b.addAction(botao(R.drawable.ic_camera, null, "camera"));
                // cabem quatro: na simulação, o do som dá lugar ao de pausar
                if (!pagina.vale("simulando")) b.addAction(botao(pagina.vale("som") ? R.drawable.ic_som : R.drawable.ic_mudo, null, "som"));
                b.addAction(botao(R.drawable.ic_fechar, null, "encerrar"));
            }
            case "chegou" -> {
                b.addAction(principal("Concluir", "encerrar"));
                if (pagina.vale("comGps")) b.addAction(botao(R.drawable.ic_vaga, "Estacionei", "estacionar"));
                if (longe) b.addAction(centralizar);
            }
            default -> {
                b.addAction(new Action.Builder().setIcon(icone(R.drawable.ic_buscar)).setTitle("Para onde?").setOnClickListener(() -> getScreenManager().push(new TelaDeBusca(getCarContext(), pagina))).build());
                if (pagina.vale("casa")) b.addAction(botao(R.drawable.ic_casa, null, "casa"));
                if (pagina.vale("trabalho")) b.addAction(botao(R.drawable.ic_trabalho, null, "trabalho"));
                if (!pagina.temGps()) b.addAction(new Action.Builder().setIcon(icone(R.drawable.ic_gps)).setTitle("Liberar GPS").setOnClickListener(this::liberarGps).build());
                else b.addAction(botao(pagina.vale("som") ? R.drawable.ic_som : R.drawable.ic_mudo, null, "som"));
            }
        }
        return b.build();
    }

    /** A pergunta do Android aparece na tela do celular */
    private void liberarGps() {
        boolean faltaSoOSempre = Localizacao.permitida(getCarContext());
        List<String> pede = faltaSoOSempre ? List.of(ACCESS_BACKGROUND_LOCATION) : List.of(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION);
        getCarContext().requestPermissions(pede, (liberadas, negadas) -> {
            if (!liberadas.isEmpty()) aoLiberarGps.run();
        });
        CarToast.makeText(getCarContext(), "Responda na tela do celular", CarToast.LENGTH_LONG).show();
    }

    private Action botao(@DrawableRes int desenho, String nome, String oQue) {
        Action.Builder a = new Action.Builder().setIcon(icone(desenho)).setOnClickListener(() -> pagina.fazer(oQue));
        if (nome != null) a.setTitle(nome);
        return a.build();
    }

    private Action principal(String nome, String oQue) {
        return new Action.Builder().setTitle(nome).setFlags(Action.FLAG_PRIMARY).setBackgroundColor(AZUL).setOnClickListener(() -> pagina.fazer(oQue)).build();
    }

    private CarIcon icone(@DrawableRes int desenho) {
        return new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), desenho)).setTint(CarColor.DEFAULT).build();
    }
}
