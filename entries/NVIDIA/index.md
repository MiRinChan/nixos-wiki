本文介绍如何在NixOS上选择和启用英伟达显卡驱动、配置双显卡笔记本电脑，以及排查黑屏、画面撕裂和唤醒故障。

## 启用

### 来自英伟达的内核模块

英伟达官方驱动通常能提供更好的性能，但与内核模块配套使用的用户空间库是专有软件。如果你希望系统完全自由且开源，请改用[Nouveau](https://zh.wikipedia.org/wiki/nouveau)。

要启用英伟达驱动，请在`services.xserver.videoDrivers`列表中添加`"nvidia"`。

> 注意：从560版驱动开始，你还需要设置`hardware.nvidia.open`。设为`true`可使用开源内核模块，设为`false`可使用专有内核模块。
>
> 开源内核模块仅支持图灵（Turing）及更新架构的显卡，包括GeForce RTX 20系列和GeForce GTX 16系列。对于受支持的显卡，英伟达建议优先使用开源内核模块，并计划逐步用它取代专有内核模块。[^1]
>
> 即使选择开源内核模块，你仍需允许安装非自由软件（unfree），因为驱动的用户空间组件仍是专有软件。英伟达的专有软件包包括`nvidia-x11`、`nvidia-settings`和`nvidia-persistenced`。

> **警告：** 如果你的笔记本电脑支持集成显卡和独立显卡混合输出（在Windows中称为MSHybrid），请配置PRIME，确保两块显卡都能正常工作。

```nix configuration.nix
{
  hardware.graphics.enable = true;
  services.xserver.videoDrivers = [ "nvidia" ];
  hardware.nvidia.open = true;  # 见上文“注意”
}
```

#### 传统分支

新版专有内核模块已不再支持开普勒（Kepler）及更早架构的显卡。这些显卡包括大多数GeForce 600、700和800M系列显卡，以及更早的型号。

如果你使用的是这类显卡，请在英伟达的传统驱动支持列表中查找对应的分支。只要该分支仍支持你的显卡，你就能继续收到驱动更新。

将`hardware.nvidia.package`设为`config.boot.kernelPackages.nvidiaPackages.legacy_<branch>`，并用分支编号替换`<branch>`。下面以470分支为例。

```nix configuration.nix
{ config, ... }: # ← 用于获取当前配置的内核所使用的软件包（包括驱动程序）
{ 
  # 最后支持开普勒架构的 GPU 的版本
  hardware.nvidia.package = config.boot.kernelPackages.nvidiaPackages.legacy_470;
}
```

Nixpkgs对传统驱动分支的支持有限。旧的或无人维护的分支可能与新版内核和X服务器不兼容，已有的补丁也可能不适用于新版软件。你可以[浏览Nixpkgs代码库](https://github.com/NixOS/nixpkgs)，也可以直接[查看Nixpkgs支持的传统驱动分支](https://github.com/NixOS/nixpkgs/blob/master/pkgs/os-specific/linux/nvidia-x11/default.nix)。

#### 测试(beta)/稳定(stable)/生产(production)分支

系统默认使用稳定分支（stable）。这个分支会根据系统架构选择可用的最新驱动版本。

- `x86-64`和`aarch64`架构仍在积极开发中，驱动版本跟随测试分支（beta）更新。
- `x86`和`ARM`架构沿用生产分支（production）的`390.xx`系列。这是最后一个支持32位系统的系列。

如果你想试用新功能，可以选择测试分支。这个分支包含实验性改动，也可能存在更多缺陷。生产分支经过更充分的测试，适合生产环境，但引入新功能的速度较慢。

与传统分支一样，你可以通过`hardware.nvidia.package`选择驱动分支。下面的配置选用生产分支。

```nix configuration.nix
{ config, ... }:
{ 
  # hardware.nvidia.package = config.boot.kernelPackages.nvidiaPackages.stable; # 默认是这样的
  # hardware.nvidia.package = config.boot.kernelPackages.nvidiaPackages.beta;
  hardware.nvidia.package = config.boot.kernelPackages.nvidiaPackages.production;
}
```

### Nouveau

Nouveau是英伟达显卡的自由驱动程序，为所有英伟达显卡提供图形加速。它的性能通常明显低于英伟达官方驱动，因此一般不推荐使用。

在某些显卡上，Nouveau需要加载非自由固件才能动态调整时钟频率（reclocking）。[^7]在另一些显卡上，Nouveau不支持这项功能。[^2]

Nouveau本身不含专有组件。如果你希望使用完全自由的操作系统，仍可以考虑Nouveau。

[^7]: [NVIDIA驱动510.39.01的GSP文档](https://download.nvidia.com/XFree86/Linux-x86_64/510.39.01/README/gsp.html)

启用图形功能后，系统会默认启用Nouveau，无需额外配置。

```nix configuration.nix
{
  hardware.graphics.enable = true;
}
```

## 配置

### 电源管理

你可以通过`hardware.nvidia.powerManagement`下的选项，让systemd管理显卡的电源状态。这些功能仍处于实验阶段。

#### 实验性管理

要让英伟达驱动管理睡眠（挂起至内存）和休眠（挂起至磁盘），请[启用实验性电源管理](https://search.nixos.org/options?channel=25.11&query=hardware.nvidia.powerManagement.enable)。以x86_64平台为例，睡眠对应ACPI S3，休眠对应ACPI S4。[^3]

```nix configuration.nix
{
  # ……
  hardware.nvidia.powerManagement.enable = true;
  # ……
}
```

#### 在不使用的时候关闭显卡

如果你的英伟达显卡采用图灵或更新的架构，可以[启用精细电源管理](https://search.nixos.org/options?channel=25.11&query=hardware.nvidia.powerManagement.finegrained)。启用这项实验性功能后，驱动会在显卡空闲时将其关闭。

```nix configuration.nix
{
  # ……
  hardware.nvidia.powerManagement.finegrained = true;
  # ……
}
```

### PRIME 混合输出

许多笔记本电脑同时配备集成显卡（集显，iGPU）和独立显卡（独显，dGPU）。集显功耗较低，适合显示桌面和应用程序窗口。游戏、视频编辑、三维渲染等任务需要更高的图形性能，通常交给独显处理。

PRIME让两块显卡协同工作。选择哪种模式，取决于你更看重性能还是电池续航，以及显示器连接到哪块显卡。

#### 常见设置

无论使用哪种PRIME模式，都要指定集显和独显的PCI总线地址（PCI bus ID）。先运行`pciutils`软件包中的`lspci`，再根据厂商和型号辨认两块显卡。每行开头的数字就是对应设备的地址。

```shell
    $ nix shell nixpkgs#pciutils -c lspci -D -d ::03xx
    0000:00:02.0 VGA compatible controller: Intel Corporation TigerLake-H GT1 [UHD Graphics] (rev 01)
    0000:01:00.0 VGA compatible controller: NVIDIA Corporation GA106M [GeForce RTX 3060 Mobile / Max-Q] (rev a1)
```

在上面的示例中，英特尔集显的地址是`0000:00:02.0`，英伟达独显的地址是`0000:01:00.0`。请以你电脑上的输出为准。

写入配置前，需要转换地址格式。

1. 按`<domain>:<bus>:<device>.<func>`识别地址的各个字段。
2. 将每个字段从十六进制转换为十进制，再按`PCI:<bus>@<domain>:<device>:<func>`排列。
3. 在`hardware.nvidia.prime`下填写两块显卡的地址。英伟达独显使用`nvidiaBusId`，英特尔集显使用`intelBusId`，AMD集显使用`amdgpuBusId`。

```nix configuration.nix
{
  hardware.nvidia.prime = {
    intelBusId = "PCI:0@0:2:0";
    nvidiaBusId = "PCI:1@0:0:0";
    # amdgpuBusId = "PCI:5@0:0:0"; # 如果你有 AMD 集显
  };
}
```

#### 卸载模式(Offload mode)

> 注意：卸载模式要求使用NixOS 20.09或更高版本，以及英伟达435.21版或更高版本的驱动。显卡须采用图灵或更新的架构。处理器须为AMD Ryzen系列，或英特尔Coffee Lake及更新型号。卸载模式与同步模式不能同时启用。

在卸载模式下，集显默认负责渲染，独显空闲时可以进入睡眠状态。你可以指定哪些程序使用独显。例如，日常办公时使用集显，启动Steam游戏时再让独显负责渲染。这样既能节省电量，又能在需要时使用独显。

要启用卸载模式，请将`hardware.nvidia.prime.offload.enable`设为`true`。

```nix configuration.nix
{
  # 对于卸载操作, 还需要用`modesetting`
  # 否则X服务器将始终在英伟达显卡上运行，
  # 从而让 GPU 始终处于开启状态 (参见 `nvidia-smi`)。
  services.xserver.videoDrivers = [
    "modesetting"  # 这是英特尔集显的例子；如果您的集成显卡是 AMD，则此处应使用“amdgpu”代替。
    "nvidia"
  ];

  hardware.nvidia.prime = {
    offload.enable = true;
    
    intelBusId = "PCI:0@0:2:0";
    nvidiaBusId = "PCI:1@0:0:0";
    # amdgpuBusId = "PCI:5@0:0:0"; # 如果你有 AMD 集显
  };
}
```

要让程序使用独显，需要先设置相应的环境变量。如果将`hardware.nvidia.prime.offload.enableOffloadCmd`设为`true`，NixOS就会生成`nvidia-offload`脚本。用这个脚本启动程序时，它会自动设置所需的环境变量。

```sh nvidia-offload
export __NV_PRIME_RENDER_OFFLOAD=1
export __NV_PRIME_RENDER_OFFLOAD_PROVIDER=NVIDIA-G0
export __GLX_VENDOR_LIBRARY_NAME=nvidia
export __VK_LAYER_NV_optimus=NVIDIA_only
exec "$@"
```

你可以用同一个程序检查两块显卡的分工。直接运行`glxgears`时，程序应使用集显。运行`nvidia-offload glxgears`时，程序应使用独显。

#### 同步模式(Sync mode)

> 注意：同步模式要求使用NixOS 19.03或更高版本，以及英伟达390.67版或更高版本的驱动。它不能与卸载模式或反向同步模式同时启用。请使用支持`services.xserver.displayManager.setupCommands`选项的显示管理器，例如LightDM、GDM或SDDM。

在同步模式下，独显负责全部渲染工作。渲染好的画面会复制到集显，再由集显输出到显示器。

这种模式可以提高性能，减少画面撕裂。独显即使空闲也不会进入睡眠状态，因此功耗较高。如果外接显示器直连独显，合上笔记本电脑的屏幕后显示异常，也可以尝试同步模式。

要启用同步模式，请将`hardware.nvidia.prime.sync.enable`设为`true`。

```nix configuration.nix
{
  hardware.nvidia.prime = {
    sync.enable = true;
    
    intelBusId = "PCI:0@0:2:0";
    nvidiaBusId = "PCI:1@0:0:0";
    # amdgpuBusId = "PCI:5@0:0:0"; # 如果你有 AMD 集显
  };
}
```

#### 反向同步模式(reverse sync modes)

> 注意：反向同步模式要求使用NixOS 23.05或更高版本，以及英伟达460.39版或更高版本的驱动。这项功能仍处于实验阶段，实际效果因系统而异。[^4]
>
> 反向同步模式不能与同步模式同时启用。请使用支持`services.xserver.displayManager.setupCommands`选项的显示管理器，例如LightDM、GDM或SDDM。

两种同步模式的区别在于由哪块显卡输出画面。常规同步模式由集显输出。反向同步模式将独显设为主要输出设备，适用于外接显示器直接连接到独显的情况。

要启用反向同步模式，请将`hardware.nvidia.prime.reverseSync.enable`设为`true`。

```nix configuration.nix
{
  hardware.nvidia.prime = {
    reverseSync.enable = true;
    
    intelBusId = "PCI:0@0:2:0";
    nvidiaBusId = "PCI:1@0:0:0";
    # amdgpuBusId = "PCI:5@0:0:0"; # 如果你有 AMD 集显
  };
}
```

### Wayland

#### 要求

要使用Wayland，请先启用内核模式设置（kernel mode setting）。

```nix configuration.nix
{
  hardware.nvidia.modesetting.enable = true;
}
```

#### 支持的混成器

- **GNOME（Wayland）**：新版英伟达驱动提供完整支持。建议至少使用535版，优先选择555版或更高版本。

- **KDE Plasma（Wayland）**：从Plasma 6开始，可以配合新版英伟达驱动使用，但仍可能遇到一些问题。

- **Hyprland**：通常可以配合新版英伟达驱动使用，但官方不保证完全兼容。更新驱动或混成器后，原本正常的功能可能出现问题。

#### PRIME 和 Wayland

- PRIME同步模式和反向同步模式**仅支持X11**。
- Wayland支持PRIME卸载模式。具体如何为应用程序选择显卡，取决于混成器。

#### 显式同步（Explicit Sync） <a id="显式同步-explicit-sync-typo-as-quot-explict-sync-quot-in-wiki-nixos-org"></a>

英伟达从555版驱动开始支持显式同步。这项功能可以提高Wayland下的帧率，减少画面闪烁和卡顿。建议使用最新版英伟达驱动。

## 技巧与窍门

{{translateByMachine}}

### 查看nixos-hardware

你可以[在nixos-hardware中查找适合你设备的配置](https://github.com/NixOS/nixos-hardware)。如果找到了对应型号，请按照项目文档启用所需的模块。这些配置通常有助于解决驱动问题。

### 多启动配置

如果你在家时常合上笔记本电脑的屏幕，接上电源和外接显示器，出门时又需要靠电池供电，可以为这两种场景分别准备一套启动配置。

接通电源时，可以使用PRIME同步模式，以提高性能并改善对外接显示器的支持。外出时，切换到卸载模式有助于延长电池续航。

通过NixOS的特化功能（specialisations），你可以在重建系统时生成多套启动配置。假设默认配置已启用PRIME同步模式，下面的示例会添加一个名为`on-the-go`的特化配置，关闭同步模式并启用卸载模式。

```nix configuration.nix
{
  specialisation.on-the-go.configuration = {
    system.nixos.tags = [ "on-the-go" ];
    hardware.nvidia.prime = {
      offload = {
        enable = lib.mkForce true;
        enableOffloadCmd = lib.mkForce true;
      };
      sync.enable = lib.mkForce false;    
    };
  };
}
```

你还可以在特化配置中调整其他设置，例如电源方案。

重建系统并重启后，在启动菜单中找到刚生成的那一代系统。外出时，选择这一代下的`on-the-go`选项即可使用卸载模式。

另请参阅[nixos-hardware的PRIME配置示例](https://github.com/NixOS/nixos-hardware/blob/master/common/gpu/nvidia/prime.nix)。

### 在非NixOS系统上使用GPU

如果你在其他Linux发行版上运行由Nix打包的程序，可以使用[nixGL提供的GL驱动包装器](https://github.com/guibou/nixGL)。

先在你的发行版中安装GPU驱动，以提供所需的内核模块。然后安装nixGL。例如，如果原先用`foobar`启动程序，安装后请改用`nixGL foobar`。

除了英伟达显卡，nixGL也适用于大多数其他显卡。

### CUDA与使用GPU进行计算

请参阅NixOS维基的[CUDA词条](https://wiki.nixos.org/wiki/CUDA)。

### 多进程服务(MPS)

多个CUDA进程可以通过NVIDIA多进程服务（MPS）共享同一个GPU上下文。有关工作原理，请参阅[NVIDIA的MPS文档](https://docs.nvidia.com/deploy/mps/index.html)。

NixOS没有为MPS提供专用模块。你可以按下面的示例创建systemd服务。

```nix configuration.nix
{ config, pkgs, ... }:
{
  systemd.services.nvidia-mps = {
    description = "NVIDIA CUDA Multi-Process Service";
    after = [ "nvidia-persistenced.service" ];
    requires = [ "nvidia-persistenced.service" ];
    wantedBy = [ "multi-user.target" ];
    path = [ config.hardware.nvidia.package.bin ];
    serviceConfig = {
      Type = "forking";
      ExecStart = "${config.hardware.nvidia.package.bin}/bin/nvidia-cuda-mps-control -d";
      ExecStop = "${pkgs.writeShellScript "nvidia-mps-stop" ''
        echo quit | ${config.hardware.nvidia.package.bin}/bin/nvidia-cuda-mps-control
      ''}";
      Restart = "on-failure";
      RestartSec = 5;
    };
  };
}
```

> **警告：** 请保留`path`选项。MPS控制守护进程通过`execlp`启动`nvidia-cuda-mps-server`，因此服务的`PATH`必须包含该程序所在的目录。
>
> 如果找不到该程序，控制守护进程看起来仍能正常启动，但服务器进程不会启动，也不会显示错误提示。此时，CUDA客户端会收到错误805（`cudaErrorMpsConnectionFailed`）。

要在Docker容器中使用MPS，必须挂载MPS管道目录并共享主机IPC命名空间。容器的基本配置请参见[Docker词条](https://wiki.nixos.org/wiki/Docker)。

```yaml
services:
  gpu-worker:
    ipc: host
    volumes:
      - /tmp/nvidia-mps:/tmp/nvidia-mps
    environment:
      CUDA_MPS_PIPE_DIRECTORY: /tmp/nvidia-mps
```

### 运行特定版本的英伟达驱动

如果你使用较新的内核，Nixpkgs提供的驱动可能无法正常构建。此时可以尝试固定驱动版本。[^5]

在配置中指定驱动版本和对应的SHA256哈希值。下面以`555.58.02`版驱动为例。

```nix configuration.nix
{ config, ... }:
{
  hardware.nvidia.package = config.boot.kernelPackages.nvidiaPackages.mkDriver {
    version = "555.58.02";
    sha256_64bit = "sha256-xctt4TPRlOJ6r5S54h5W6PT6/3Zy2R4ASNFPu8TSHKM=";
    sha256_aarch64 = "sha256-xctt4TPRlOJ6r5S54h5W6PT6/3Zy2R4ASNFPu8TSHKM=";
    openSha256 = "sha256-ZpuVZybW6CFN/gz9rx+UJvQ715FZnAOYfHn5jt5Z2C8=";
    settingsSha256 = "sha256-ZpuVZybW6CFN/gz9rx+UJvQ715FZnAOYfHn5jt5Z2C8=";
    persistencedSha256 = lib.fakeSha256;
  };
};
```

要改用其他版本，请按以下步骤操作。

1. 将`version`改为所需的驱动版本。
2. 将各项SHA256哈希值更新为该版本对应的值。
3. 运行`sudo nixos-rebuild switch`，应用配置并加载指定版本的驱动。

## 疑难解答

{{translateByMachine}}

### 启动进入文本模式

如果系统启动后只显示文本终端，无法进入图形界面，可以尝试手动添加英伟达内核模块。

```nix
boot.initrd.kernelModules = [ "nvidia" ];
boot.extraModulePackages = [ config.boot.kernelPackages.nvidia_x11 ];
```

### 画面撕裂问题

如果你在X11下使用PRIME，可以先尝试同步模式。如果画面仍然撕裂，可以尝试强制启用完整合成管道（composition pipeline）。

> 注意：强制启用完整合成管道可能会降低部分OpenGL应用的性能，也可能导致WebGL应用显示异常。高负载任务结束后，显卡还可能需要更长时间才能降低时钟频率。

```nix configuration.nix
hardware.nvidia.forceFullCompositionPipeline = true;
```

### Picom 闪烁问题

如果使用Picom时画面闪烁，可以尝试以下配置。

```conf ~/.config/picom/picom.conf
unredir-if-possible = false;
backend = "xrender"; # 如果 xrender 无效，尝试 "glx"
vsync = true;
```

### 挂起/恢复时的图形损坏和系统崩溃

如果系统从挂起状态恢复后出现花屏或崩溃，可以尝试设置`powerManagement.enable = true`。这项设置本身也可能导致挂起异常。

另一个办法是设置`hardware.nvidia.powerManagement.enable = true`，启用英伟达驱动的电源管理功能。该选项默认为`false`。

> 注意：启用`hardware.nvidia.powerManagement.enable`后，驱动默认将显存内容保存到`/tmp`。如果`/tmp`使用tmpfs，且可用空间不足以容纳显存内容，系统可能无法正常恢复，导致黑屏。
>
> 遇到这种情况，可以通过内核参数指定一个空间充足的目录，例如`/var/tmp`。
>
> ```nix configuration.nix
> boot.kernelParams = [ "nvidia.NVreg_TemporaryFilePath=/var/tmp" ];
> ```

如果你的英伟达显卡采用图灵或更新的架构，可以使用`hardware.nvidia.powerManagement.finegrained`选项。有关详情，请参阅[NVIDIA动态电源管理文档](https://download.nvidia.com/XFree86/Linux-x86_64/460.73.01/README/dynamicpowermanagement.html)。

为防止GNOME Shell在休眠期间访问图形硬件，可以尝试[在休眠前暂停GNOME Shell](https://discourse.nixos.org/t/suspend-resume-cycling-on-system-resume/32322/12)。系统唤醒后，再恢复该进程。[^6]

---

有时，系统从挂起状态恢复后会出现花屏。尝试上述设置后，系统又可能在唤醒后约20到30秒内自动休眠。如果你同时遇到这两个问题，可以尝试下面的配置。它会在挂起或休眠前暂停GNOME Shell，在系统唤醒后恢复该进程，并启用英伟达驱动的电源管理功能。

```nix configuration.nix
{
  # https://discourse.nixos.org/t/black-screen-after-suspend-hibernate-with-nvidia/54341/6
  # https://discourse.nixos.org/t/suspend-problem/54033/28
  systemd = {
    # 不确定是否还需要此项。
    services.systemd-suspend.environment.SYSTEMD_SLEEP_FREEZE_USER_SESSIONS = "false";

    services."gnome-suspend" = {
      description = "suspend gnome shell"; # 暂停 gnome shell
      before = [
        "systemd-suspend.service"
        "systemd-hibernate.service"
        "nvidia-suspend.service"
        "nvidia-hibernate.service"
      ];
      wantedBy = [
        "systemd-suspend.service"
        "systemd-hibernate.service"
      ];
      serviceConfig = {
        Type = "oneshot";
        ExecStart = ''${pkgs.procps}/bin/pkill -f -STOP ${pkgs.gnome-shell}/bin/gnome-shell'';
      };
    };
    services."gnome-resume" = {
      description = "resume gnome shell"; # 恢复 gnome shell
      after = [
        "systemd-suspend.service"
        "systemd-hibernate.service"
        "nvidia-resume.service"
      ];
      wantedBy = [
        "systemd-suspend.service"
        "systemd-hibernate.service"
      ];
      serviceConfig = {
        Type = "oneshot";
        ExecStart = ''${pkgs.procps}/bin/pkill -f -CONT ${pkgs.gnome-shell}/bin/gnome-shell'';
      };
    };
  };

  # https://discourse.nixos.org/t/black-screen-after-suspend-hibernate-with-nvidia/54341/23
  hardware.nvidia.powerManagement.enable = true;
}
```

### 笔记本电脑黑屏 <a id="笔记本电脑上黑屏或-quot-什么都不管用-quot"></a>

如果切换到虚拟终端或退出X会话时出现黑屏，可能是英特尔集显的`i915`模块或AMD集显的`amdgpu`模块与英伟达驱动发生了冲突。另请参见[NVIDIA显卡与i915内核模块冲突的讨论](https://discourse.nixos.org/t/nvidia-gpu-and-i915-kernel-module/21307/3)。

你可以尝试将集显的内核模块加入黑名单，以禁用集显。请根据集显型号选择对应的配置。

```nix
# 英特尔
boot.kernelParams = [ "module_blacklist=i915" ];
# AMD
boot.kernelParams = [ "module_blacklist=amdgpu" ];
```

### NVIDIA Docker容器

请参阅Docker词条，了解[如何在Docker容器中使用NVIDIA显卡](https://wiki.nixos.org/wiki/Docker#NVIDIA_Docker_Containers)。

## 禁用

### 来自英伟达的内核模块 <a id="禁用-英伟达内核模块"></a>

通常，从`services.xserver.videoDrivers`列表中移除`"nvidia"`即可禁用英伟达内核模块。如果模块仍会加载，可以手动将它们加入黑名单。

```nix
{ 
  boot.blacklistedKernelModules = [
    "nvidia"
    "nvidiafb"
    "nvidia-drm"
    "nvidia-uvm"
    "nvidia-modeset"
  ];
}
```

### Nouveau <a id="禁用-nouveau"></a>

要禁用Nouveau驱动，请将`nouveau`内核模块加入黑名单。

> 注意：使用专有驱动时，系统默认会将`nouveau`加入黑名单。

```nix
{
  boot.blacklistedKernelModules = [ "nouveau" ];
}
```

> **警告：** 同时禁用英伟达内核模块和Nouveau会使这块显卡无法使用。

[^1]: [NVIDIA Transitions Fully Towards Open-Source GPU Kernel Modules](https://developer.nvidia.com/blog/nvidia-transitions-fully-towards-open-source-gpu-kernel-modules/)

[^2]: [Nouveau Persevered In 2017 For Open-Source NVIDIA But 2018 Could Be Much Better 上的讨论](https://www.phoronix.com/forums/forum/linux-graphics-x-org-drivers/open-source-nvidia-linux-nouveau/998310-nouveau-persevered-in-2017-for-open-source-nvidia-but-2018-could-be-much-better#post998316)

[^3]: [Chapter 21. Configuring Power Management Support](https://download.nvidia.com/XFree86/Linux-x86_64/595.71.05/README/powermanagement.html)

[^4]: [The all new OutputSink feature aka reverse PRIME](https://forums.developer.nvidia.com/t/the-all-new-outputsink-feature-aka-reverse-prime/129828/67)

[^5]: [nixpkgs #429624#comment3189861599](https://github.com/NixOS/nixpkgs/issues/429624#issuecomment-3189861599)

[^6]: [Suspend/resume cycling on system resume](https://discourse.nixos.org/t/suspend-resume-cycling-on-system-resume/32322/12)
