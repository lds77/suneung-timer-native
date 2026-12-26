Pod::Spec.new do |s|
  s.name           = 'AskReview'
  s.version        = '1.0.0'
  s.summary        = 'Asks for a rating with the App Store prompt (StoreKit)'
  s.description    = 'The only rating prompt this app shows on iOS (App Review Guidelines 5.6.1)'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.{h,m,mm,swift}'
end
