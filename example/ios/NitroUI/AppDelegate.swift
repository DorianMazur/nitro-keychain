import NitroUIApp
import NitroUIDev
import NitroUIRuntime
import UIKit

@main
final class AppDelegate: NitroUIAppDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    let accent = UIColor(red: 0xe5 / 255.0, green: 0xbd / 255.0, blue: 0x78 / 255.0, alpha: 1)
    let appearance = UITabBarAppearance()
    appearance.stackedItemPositioning = .centered
    appearance.stackedItemWidth = 128
    let labelFont = UIFontMetrics(forTextStyle: .footnote)
      .scaledFont(for: .systemFont(ofSize: 14, weight: .semibold))
    for layout in [appearance.stackedLayoutAppearance, appearance.inlineLayoutAppearance, appearance.compactInlineLayoutAppearance] {
      layout.normal.titleTextAttributes = [.font: labelFont, .foregroundColor: UIColor.lightText]
      layout.selected.titleTextAttributes = [.font: labelFont, .foregroundColor: accent]
    }
    let tabBar = UITabBar.appearance()
    tabBar.tintColor = accent
    tabBar.standardAppearance = appearance
    tabBar.scrollEdgeAppearance = appearance
    nitroUIRegisterAppModules()
    registerDevLoader()
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}
