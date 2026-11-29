/*
 * Fluent 영어스튜디오 네이티브 Windows 런처 (scripts/FluentStudioLauncher.cs)
 *
 * [실생활 비유]
 * 매번 검은색 명령 프롬프트(CMD)를 열어 `cd ...`와 `npm run dev`를 칠 필요 없이,
 * 바탕화면의 아이콘을 일반 PC 프로그램처럼 더블클릭하면:
 * 1) 백그라운드에서 영어스튜디오 로컬 서버(유튜브 실제 자막 추출기 + Fluent 6종 DB 브리지)를 자동 시동하고,
 * 2) 서버 준비가 끝나는 즉시(약 1.5초) 웹브라우저로 스튜디오 화면을 활짝 열어주며,
 * 3) 다 공부한 뒤 [서버 안전 종료] 버튼이나 창 닫기(X)를 누르면 잔여 프로세스 없이 깔끔히 꺼주는 '스마트 시동 리모컨'입니다!
 */
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace FluentStudioLauncher
{
    // [1구역: 메인 미니 컨트롤러 윈도우 정의 (Warm Studio v4 크림·코랄 테마 적용)]
    public class LauncherForm : Form
    {
        private readonly string projectDir = @"C:\Users\domod\.gemini\antigravity\scratch\fluent";
        private string activeUrl = "http://localhost:5173";
        private Process serverProcess = null;
        private bool browserOpenedOnce = false;
        private bool isShuttingDown = false;

        private Label statusBadge;
        private Label urlLabel;
        private Button openBrowserBtn;
        private Button openAppModeBtn;
        private Button stopExitBtn;
        private NotifyIcon trayIcon;

        public LauncherForm()
        {
            Text = "Fluent 영어스튜디오 런처 (Warm v4)";
            Size = new Size(420, 245);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(255, 251, 245); // 크림(#FFFBF5)

            Icon appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            if (appIcon != null)
            {
                Icon = appIcon;
            }

            // 상단 타이틀
            Label titleLabel = new Label
            {
                Text = "Fluent 영어스튜디오 컨트롤러",
                Font = new Font("맑은 고딕", 13F, FontStyle.Bold),
                ForeColor = Color.FromArgb(44, 34, 30), // 에스프레소(#2C221E)
                Location = new Point(22, 18),
                AutoSize = true
            };
            Controls.Add(titleLabel);

            // 실시간 상태 표시줄
            statusBadge = new Label
            {
                Text = "▶ 스튜디오 서버를 시동하고 있습니다...",
                Font = new Font("맑은 고딕", 9.5F, FontStyle.Bold),
                ForeColor = Color.FromArgb(234, 88, 12), // 코랄 오렌지
                Location = new Point(24, 52),
                Size = new Size(365, 22)
            };
            Controls.Add(statusBadge);

            // 접속 주소 안내
            urlLabel = new Label
            {
                Text = "접속 주소: http://localhost:5173 (이 창을 닫으면 서버가 자동 종료됩니다)",
                Font = new Font("맑은 고딕", 8.5F, FontStyle.Regular),
                ForeColor = Color.FromArgb(110, 88, 79), // 코코아(#6E584F)
                Location = new Point(24, 76),
                Size = new Size(370, 20)
            };
            Controls.Add(urlLabel);

            // [▶ 스튜디오 화면 열기] 메인 코랄 버튼
            openBrowserBtn = new Button
            {
                Text = "▶ 스튜디오 화면 열기",
                Font = new Font("맑은 고딕", 10F, FontStyle.Bold),
                BackColor = Color.FromArgb(249, 115, 22), // 코랄(#F97316)
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Location = new Point(24, 108),
                Size = new Size(176, 42),
                Cursor = Cursors.Hand
            };
            openBrowserBtn.FlatAppearance.BorderSize = 0;
            openBrowserBtn.Click += (s, e) => OpenStudioInBrowser(false);
            Controls.Add(openBrowserBtn);

            // [[APP] 독립 앱 창으로 열기] 버튼 (Chrome/Edge --app 모드)
            openAppModeBtn = new Button
            {
                Text = "[APP] 독립 창으로 열기",
                Font = new Font("맑은 고딕", 9.5F, FontStyle.Bold),
                BackColor = Color.FromArgb(247, 239, 229), // 오트(#F7EFE5)
                ForeColor = Color.FromArgb(44, 34, 30),
                FlatStyle = FlatStyle.Flat,
                Location = new Point(210, 108),
                Size = new Size(176, 42),
                Cursor = Cursors.Hand
            };
            openAppModeBtn.FlatAppearance.BorderColor = Color.FromArgb(254, 215, 170);
            openAppModeBtn.Click += (s, e) => OpenStudioInBrowser(true);
            Controls.Add(openAppModeBtn);

            // [■ 서버 안전 종료] 하단 버튼
            stopExitBtn = new Button
            {
                Text = "■ 서버 안전 종료 및 닫기",
                Font = new Font("맑은 고딕", 9F, FontStyle.Bold),
                BackColor = Color.White,
                ForeColor = Color.FromArgb(190, 18, 60),
                FlatStyle = FlatStyle.Flat,
                Location = new Point(24, 158),
                Size = new Size(362, 34),
                Cursor = Cursors.Hand
            };
            stopExitBtn.FlatAppearance.BorderColor = Color.FromArgb(254, 205, 211);
            stopExitBtn.Click += (s, e) => ShutdownAndExit();
            Controls.Add(stopExitBtn);

            // [2구역: 시스템 트레이 아이콘 구성 — 창을 최소화해도 트레이에서 즉시 복귀 가능]
            ContextMenu trayMenu = new ContextMenu();
            trayMenu.MenuItems.Add("스튜디오 화면 열기", (s, e) => OpenStudioInBrowser(false));
            trayMenu.MenuItems.Add("독립 앱 창으로 열기", (s, e) => OpenStudioInBrowser(true));
            trayMenu.MenuItems.Add("컨트롤러 창 보기", (s, e) => { Show(); WindowState = FormWindowState.Normal; Activate(); });
            trayMenu.MenuItems.Add("-");
            trayMenu.MenuItems.Add("서버 안전 종료", (s, e) => ShutdownAndExit());

            trayIcon = new NotifyIcon
            {
                Icon = appIcon ?? SystemIcons.Application,
                Text = "Fluent 영어스튜디오 (실행 중)",
                ContextMenu = trayMenu,
                Visible = true
            };
            trayIcon.DoubleClick += (s, e) => OpenStudioInBrowser(false);

            Shown += (s, e) => ThreadPool.QueueUserWorkItem(_ => BootOrReuseServer());
            FormClosing += (s, e) =>
            {
                if (!isShuttingDown)
                {
                    ShutdownServerProcess();
                    trayIcon.Visible = false;
                }
            };
        }

        // [3구역: 서버 생존 확인, 백그라운드 기동, 포트 자동 감지 및 브라우저 자동 오픈]
        private void BootOrReuseServer()
        {
            if (!Directory.Exists(projectDir))
            {
                UpdateStatus("[X] 프로젝트 폴더를 찾을 수 없습니다: " + projectDir, Color.Firebrick);
                return;
            }

            // 이미 5173 포트에 스튜디오 서버가 켜져 있으면 중복 실행 없이 즉시 브라우저 오픈!
            if (IsHttpReady(activeUrl))
            {
                UpdateStatus("● 이미 실행 중인 스튜디오 서버에 연결됨 (" + activeUrl + ")", Color.FromArgb(16, 185, 129));
                OpenStudioInBrowser(false);
                return;
            }

            // node_modules가 없을 때만 최초 1회 자동 설치
            string nodeModulesPath = Path.Combine(projectDir, "node_modules");
            if (!Directory.Exists(nodeModulesPath))
            {
                UpdateStatus("▶ 최초 1회 필수 패키지를 설치 중입니다 (약 20초)...", Color.FromArgb(234, 88, 12));
                Process installProc = Process.Start(new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = "/c npm install",
                    WorkingDirectory = projectDir,
                    CreateNoWindow = true,
                    UseShellExecute = false
                });
                if (installProc != null) installProc.WaitForExit();
            }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = "/c npm run dev -- --host 127.0.0.1",
                    WorkingDirectory = projectDir,
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };

                serverProcess = new Process { StartInfo = psi };
                serverProcess.OutputDataReceived += OnServerOutput;
                serverProcess.ErrorDataReceived += OnServerOutput;
                serverProcess.Start();
                serverProcess.BeginOutputReadLine();
                serverProcess.BeginErrorReadLine();

                // 최대 15초 동안 0.3초 간격으로 서버 응답 확인 후 즉시 브라우저 실행
                for (int i = 0; i < 50; i++)
                {
                    if (isShuttingDown) return;
                    if (IsHttpReady(activeUrl))
                    {
                        UpdateStatus("● 스튜디오 서버 실행 중 (" + activeUrl + ")", Color.FromArgb(5, 150, 105));
                        if (!browserOpenedOnce)
                        {
                            browserOpenedOnce = true;
                            OpenStudioInBrowser(false);
                        }
                        return;
                    }
                    Thread.Sleep(300);
                }

                UpdateStatus("● 서버 기동 완료 — 버튼을 눌러 화면을 여세요 (" + activeUrl + ")", Color.FromArgb(5, 150, 105));
                if (!browserOpenedOnce)
                {
                    browserOpenedOnce = true;
                    OpenStudioInBrowser(false);
                }
            }
            catch (Exception ex)
            {
                UpdateStatus("❌ 서버 시작 오류: " + ex.Message, Color.Firebrick);
            }
        }

        private void OnServerOutput(object sender, DataReceivedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.Data)) return;
            // ANSI 컬러 코드 제거 후 실제 할당 포트(예: 5173, 5174) 자동 추적
            string clean = Regex.Replace(e.Data, @"\x1B\[[0-9;]*[mK]", "");
            Match m = Regex.Match(clean, @"http://(?:localhost|127\.0\.0\.1):(\d+)");
            if (m.Success)
            {
                activeUrl = "http://localhost:" + m.Groups[1].Value;
                BeginInvoke((Action)(() =>
                {
                    urlLabel.Text = "접속 주소: " + activeUrl + " (이 창을 닫으면 서버가 자동 종료됩니다)";
                }));
            }
        }

        private bool IsHttpReady(string url)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = 700;
                req.Method = "GET";
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    return (int)resp.StatusCode >= 200 && (int)resp.StatusCode < 500;
                }
            }
            catch
            {
                return false;
            }
        }

        private void UpdateStatus(string text, Color color)
        {
            if (IsDisposed) return;
            try
            {
                BeginInvoke((Action)(() =>
                {
                    statusBadge.Text = text;
                    statusBadge.ForeColor = color;
                }));
            }
            catch
            {
                // ignore
            }
        }

        // [4구역: 일반 브라우저 탭 또는 독립 데스크톱 앱 창(--app) 실행기]
        private void OpenStudioInBrowser(bool appWindowMode)
        {
            try
            {
                if (appWindowMode)
                {
                    string[] browserPaths = new string[]
                    {
                        @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                        @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
                        @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                        @"C:\Program Files\Microsoft\Edge\Application\msedge.exe"
                    };
                    foreach (string bPath in browserPaths)
                    {
                        if (File.Exists(bPath))
                        {
                            Process.Start(new ProcessStartInfo
                            {
                                FileName = bPath,
                                Arguments = "--app=" + activeUrl,
                                UseShellExecute = true
                            });
                            return;
                        }
                    }
                }

                Process.Start(new ProcessStartInfo
                {
                    FileName = activeUrl,
                    UseShellExecute = true
                });
            }
            catch
            {
                // ignore
            }
        }

        // [5구역: 자식 프로세스 트리(node.exe) 완전 종료 정리기]
        private void ShutdownServerProcess()
        {
            try
            {
                if (serverProcess != null && !serverProcess.HasExited)
                {
                    Process killProc = Process.Start(new ProcessStartInfo
                    {
                        FileName = "taskkill.exe",
                        Arguments = "/PID " + serverProcess.Id + " /T /F",
                        CreateNoWindow = true,
                        UseShellExecute = false
                    });
                    if (killProc != null) killProc.WaitForExit(2000);
                }
            }
            catch
            {
                // ignore
            }
        }

        private void ShutdownAndExit()
        {
            isShuttingDown = true;
            trayIcon.Visible = false;
            ShutdownServerProcess();
            Application.Exit();
        }
    }

    static class Program
    {
        [STAThread]
        static void Main()
        {
            bool createdNew;
            using (Mutex mutex = new Mutex(true, "AntigravityFluentWarmStudioLauncherV4", out createdNew))
            {
                if (!createdNew)
                {
                    // 이미 런처가 켜져 있을 때 바탕화면 아이콘을 또 더블클릭하면 즉시 브라우저로 스튜디오를 열어줌!
                    try
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = "http://localhost:5173",
                            UseShellExecute = true
                        });
                    }
                    catch { }
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new LauncherForm());
            }
        }
    }
}
